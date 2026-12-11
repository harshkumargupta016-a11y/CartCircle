import type { DatabaseSync } from "node:sqlite";
import { BRAND_CONFIG, type QuickCommercePlatform } from "@/config/brand";
import { CATALOG_ITEMS, isItemRestricted } from "@/config/catalog";
import { runInTransaction } from "@/db/local-db";
import {
  buildHostRewardPostings,
  buildHostSettlementPostings,
  buildLateCancelDeductionPostings,
  buildLockPostings,
  buildTakeoverClaimPostings,
  buildUnclaimedHostReimbursementPostings,
  buildUnlockPostings,
  userLockedAccount,
} from "@/domain/ledger";
import { computeFairPickupPoint, haversineMeters, type GeoPoint } from "@/domain/pickup-point";
import { computeProportionalFeeSplit } from "@/domain/fee-split";
import { suggestGapFiller } from "@/domain/knapsack";
import {
  assertCircleTransition,
  isHandoverConfirmed,
  isReadyCheckSatisfied,
  type CircleStatus,
} from "@/domain/state-machine";
import { billCheckProvider, type BillCheckResult } from "@/providers/ocr";
import { checkChatRateLimit, emitCircleUpdate } from "@/server/realtime";
import { getAccountBalance, postLedgerEntriesTx } from "./wallet-service";

export class DomainRuleError extends Error {
  constructor(message: string, public readonly statusCode = 400) {
    super(message);
    this.name = "DomainRuleError";
  }
}

interface CircleRow {
  id: string;
  host_id: string;
  title: string;
  locality: string;
  platform: QuickCommercePlatform;
  threshold_paise: number;
  delivery_fee_paise: number;
  small_cart_fee_paise: number;
  status: CircleStatus;
  radius_meters: number;
  center_lat: number;
  center_lng: number;
  pickup_lat: number;
  pickup_lng: number;
  pickup_landmark: string;
  women_safety_only: number;
  closes_at: string;
  ordered_at: string | null;
  delivered_at: string | null;
  auto_confirm_at: string | null;
  bill_image_url: string | null;
  bill_check_json: string | null;
  created_at: string;
}

interface MemberRow {
  id: string;
  circle_id: string;
  user_id: string;
  role: "host" | "member";
  member_lat: number;
  member_lng: number;
  checked_in_at: string | null;
  check_in_method: string | null;
  confirmed_handover_at: string | null;
  status: string;
  joined_at: string;
  first_name?: string;
  trust_score?: number;
  reliable_payer_badge?: number;
  on_time_pickup_badge?: number;
}

interface BasketItemRow {
  id: string;
  circle_id: string;
  member_id: string;
  catalog_item_id: string;
  name: string;
  pack_size: string;
  qty: number;
  unit_price_paise: number;
  status: "active" | "cancelled_pre" | "up_for_grabs" | "claimed" | "unclaimed_host";
  updated_at: string;
}

interface TakeoverRow {
  id: string;
  basket_item_id: string;
  circle_id: string;
  original_member_id: string;
  claimed_by_member_id: string | null;
  real_cost_paise: number;
  expires_at: string;
  status: "open" | "claimed" | "expired";
  created_at: string;
}

function approxCoord(val: number): number {
  // Round to ~300 m grid so exact coordinates stay private until user joins circle
  return Number((Math.round(val * 350) / 350).toFixed(4));
}

function getCircleTotalPaise(db: DatabaseSync, circleId: string): number {
  const row = db
    .prepare(
      "SELECT COALESCE(SUM(qty * unit_price_paise), 0) AS total FROM basket_items WHERE circle_id = ? AND status IN ('active', 'claimed')"
    )
    .get(circleId) as { total: number };
  return Number(row?.total ?? 0);
}

function recomputeAndStorePickupPointTx(db: DatabaseSync, circle: CircleRow): void {
  const members = db
    .prepare(
      `SELECT cm.user_id AS memberId, u.first_name AS firstName, cm.member_lat AS lat, cm.member_lng AS lng
       FROM circle_members cm
       JOIN users u ON u.id = cm.user_id
       WHERE cm.circle_id = ? AND cm.status = 'active'`
    )
    .all(circle.id) as Array<{ memberId: string; firstName: string; lat: number; lng: number }>;

  if (members.length === 0) return;

  const result = computeFairPickupPoint(
    members.map((m) => ({
      memberId: m.memberId,
      firstName: m.firstName,
      location: { lat: m.lat, lng: m.lng },
    })),
    { womenSafetyOnly: Boolean(circle.women_safety_only) }
  );

  db.prepare(
    "UPDATE circles SET pickup_lat = ?, pickup_lng = ?, pickup_landmark = ? WHERE id = ?"
  ).run(
    result.suggestedLandmark.lat,
    result.suggestedLandmark.lng,
    result.suggestedLandmark.name,
    circle.id
  );
}

export function createCircle(
  db: DatabaseSync,
  input: {
    hostUserId: string;
    title: string;
    locality: string;
    platform: QuickCommercePlatform;
    thresholdPaise?: number;
    windowMinutes?: number;
    radiusMeters?: number;
    womenSafetyOnly?: boolean;
  }
) {
  const platformCfg = BRAND_CONFIG.platforms[input.platform];
  if (!platformCfg) throw new DomainRuleError("Unsupported platform.");

  const radius = Math.min(
    BRAND_CONFIG.maxRadiusMeters,
    Math.max(BRAND_CONFIG.minRadiusMeters, input.radiusMeters ?? BRAND_CONFIG.defaultRadiusMeters)
  );
  const windowMin = Math.min(60, Math.max(5, input.windowMinutes ?? 10));
  const threshold = input.thresholdPaise ?? platformCfg.freeDeliveryThresholdPaise;

  const circleId = runInTransaction(db, () => {
    const host = db
      .prepare("SELECT id, first_name, lat, lng, locality FROM users WHERE id = ? AND deleted_at IS NULL")
      .get(input.hostUserId) as
      | { id: string; first_name: string; lat: number; lng: number; locality: string }
      | undefined;
    if (!host) throw new DomainRuleError("Host user not found.", 404);

    const pickup = computeFairPickupPoint(
      [{ memberId: host.id, firstName: host.first_name, location: { lat: host.lat, lng: host.lng } }],
      { womenSafetyOnly: Boolean(input.womenSafetyOnly) }
    );

    const now = new Date();
    const closesAt = new Date(now.getTime() + windowMin * 60_000).toISOString();
    const id = `cir_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

    db.prepare(
      `INSERT INTO circles (
        id, host_id, title, locality, platform, threshold_paise, delivery_fee_paise, small_cart_fee_paise,
        status, radius_meters, center_lat, center_lng, pickup_lat, pickup_lng, pickup_landmark,
        women_safety_only, closes_at, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'OPEN', ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      host.id,
      input.title.trim(),
      input.locality.trim() || host.locality,
      input.platform,
      threshold,
      platformCfg.typicalDeliveryFeePaise,
      platformCfg.smallCartFeePaise,
      radius,
      host.lat,
      host.lng,
      pickup.suggestedLandmark.lat,
      pickup.suggestedLandmark.lng,
      pickup.suggestedLandmark.name,
      input.womenSafetyOnly ? 1 : 0,
      closesAt,
      now.toISOString()
    );

    db.prepare(
      `INSERT INTO circle_members (id, circle_id, user_id, role, member_lat, member_lng, joined_at)
       VALUES (?, ?, ?, 'host', ?, ?, ?)`
    ).run(`cm_${Date.now()}`, id, host.id, host.lat, host.lng, now.toISOString());

    return id;
  });

  emitCircleUpdate(circleId, "circle_created");
  return getCircleDetail(db, circleId, input.hostUserId);
}

export function listNearbyCircles(
  db: DatabaseSync,
  params: {
    lat: number;
    lng: number;
    radiusMeters: number;
    viewerUserId?: string;
    womenSafetyOnly?: boolean;
  }
) {
  runSweep(db, Date.now());

  const rows = db
    .prepare(
      `SELECT c.*, u.first_name AS host_first_name, u.trust_score AS host_trust_score
       FROM circles c
       JOIN users u ON u.id = c.host_id
       WHERE c.status NOT IN ('CLOSED', 'REFUNDED')
       ORDER BY c.created_at DESC`
    )
    .all() as unknown as Array<CircleRow & { host_first_name: string; host_trust_score: number }>;

  const viewerMembershipIds = new Set<string>();
  if (params.viewerUserId) {
    const joined = db
      .prepare("SELECT circle_id FROM circle_members WHERE user_id = ? AND status = 'active'")
      .all(params.viewerUserId) as Array<{ circle_id: string }>;
    joined.forEach((j) => viewerMembershipIds.add(j.circle_id));
  }

  return rows
    .filter((c) => {
      if (params.womenSafetyOnly && !c.women_safety_only) return false;
      const dist = haversineMeters({ lat: params.lat, lng: params.lng }, { lat: c.center_lat, lng: c.center_lng });
      return dist <= Math.max(params.radiusMeters, c.radius_meters);
    })
    .map((c) => {
      const dist = Math.round(
        haversineMeters({ lat: params.lat, lng: params.lng }, { lat: c.center_lat, lng: c.center_lng })
      );
      const totalPaise = getCircleTotalPaise(db, c.id);
      const memberCountRow = db
        .prepare("SELECT COUNT(*) AS cnt FROM circle_members WHERE circle_id = ? AND status = 'active'")
        .get(c.id) as { cnt: number };
      const isMember = viewerMembershipIds.has(c.id);

      return {
        id: c.id,
        title: c.title,
        locality: c.locality,
        platform: c.platform,
        platformLabel: BRAND_CONFIG.platforms[c.platform].label,
        status: c.status,
        thresholdPaise: c.threshold_paise,
        totalPaise,
        memberCount: Number(memberCountRow.cnt),
        radiusMeters: c.radius_meters,
        distanceMeters: dist,
        womenSafetyOnly: Boolean(c.women_safety_only),
        hostFirstName: c.host_first_name,
        hostTrustScore: c.host_trust_score,
        closesAt: c.closes_at,
        // Mask exact pickup coordinates until user is a confirmed member
        pickupLandmark: isMember ? c.pickup_landmark : `Near ${c.locality} public pickup spot`,
        centerLat: isMember ? c.center_lat : approxCoord(c.center_lat),
        centerLng: isMember ? c.center_lng : approxCoord(c.center_lng),
        isMember,
      };
    });
}

export function getCircleDetail(db: DatabaseSync, circleId: string, viewerUserId?: string) {
  runSweep(db, Date.now());

  const circle = db.prepare("SELECT * FROM circles WHERE id = ?").get(circleId) as CircleRow | undefined;
  if (!circle) throw new DomainRuleError("Circle not found.", 404);

  const members = db
    .prepare(
      `SELECT cm.*, u.first_name, u.trust_score, u.reliable_payer_badge, u.on_time_pickup_badge
       FROM circle_members cm
       JOIN users u ON u.id = cm.user_id
       WHERE cm.circle_id = ? AND cm.status = 'active'
       ORDER BY cm.joined_at ASC`
    )
    .all(circleId) as unknown as MemberRow[];

  const items = db
    .prepare(
      `SELECT bi.*, u.first_name AS member_first_name
       FROM basket_items bi
       JOIN users u ON u.id = bi.member_id
       WHERE bi.circle_id = ?
       ORDER BY bi.updated_at ASC`
    )
    .all(circleId) as unknown as Array<BasketItemRow & { member_first_name: string }>;

  const takeovers = db
    .prepare(
      `SELECT t.*, bi.name AS item_name, bi.pack_size, bi.qty, u.first_name AS original_first_name
       FROM takeover_offers t
       JOIN basket_items bi ON bi.id = t.basket_item_id
       JOIN users u ON u.id = t.original_member_id
       WHERE t.circle_id = ?
       ORDER BY t.created_at DESC`
    )
    .all(circleId) as unknown as Array<
    TakeoverRow & { item_name: string; pack_size: string; qty: number; original_first_name: string }
  >;

  const openDisputes = db
    .prepare(
      `SELECT d.*, u.first_name AS raised_by_name
       FROM disputes d
       JOIN users u ON u.id = d.raised_by_user_id
       WHERE d.circle_id = ?
       ORDER BY d.created_at DESC`
    )
    .all(circleId) as Array<{
    id: string;
    circle_id: string;
    basket_item_id: string | null;
    raised_by_user_id: string;
    raised_by_name: string;
    reason: string;
    photo_data_url: string | null;
    status: string;
    resolution_note: string | null;
    created_at: string;
  }>;

  const messages = db
    .prepare(
      `SELECT m.id, m.user_id, u.first_name, m.body, m.created_at
       FROM circle_messages m
       JOIN users u ON u.id = m.user_id
       WHERE m.circle_id = ?
       ORDER BY m.created_at ASC
       LIMIT 60`
    )
    .all(circleId) as Array<{
    id: string;
    user_id: string;
    first_name: string;
    body: string;
    created_at: string;
  }>;

  const viewerIsMember = Boolean(viewerUserId && members.some((m) => m.user_id === viewerUserId));

  const activeItems = items.filter((i) => i.status === "active" || i.status === "claimed");
  const totalPaise = activeItems.reduce((s, i) => s + i.qty * i.unit_price_paise, 0);

  // Proportional fee split & exact rupee savings (Rule 8)
  const subtotalsByMember = members.map((m) => ({
    memberId: m.user_id,
    subtotalPaise: activeItems
      .filter((i) => i.member_id === m.user_id)
      .reduce((s, i) => s + i.qty * i.unit_price_paise, 0),
  }));

  const feeBreakdown = computeProportionalFeeSplit(subtotalsByMember, {
    pooledFeePaise: circle.delivery_fee_paise + circle.small_cart_fee_paise,
    soloDeliveryFeePaise: circle.delivery_fee_paise,
    soloSmallCartFeePaise: circle.small_cart_fee_paise,
    thresholdPaise: circle.threshold_paise,
  });

  const pickupAnalysis =
    members.length > 0
      ? computeFairPickupPoint(
          members.map((m) => ({
            memberId: m.user_id,
            firstName: m.first_name ?? "Neighbour",
            location: { lat: m.member_lat, lng: m.member_lng },
          })),
          { womenSafetyOnly: Boolean(circle.women_safety_only) }
        )
      : null;

  const checkedInCount = members.filter((m) => Boolean(m.checked_in_at)).length;
  const confirmedCount = members.filter((m) => Boolean(m.confirmed_handover_at)).length;
  const shortfallPaise = Math.max(0, circle.threshold_paise - totalPaise);

  // Consolidated checklist for host (Rule: item, total quantity, who it is for, approx price)
  const consolidatedMap = new Map<
    string,
    {
      catalogItemId: string;
      name: string;
      packSize: string;
      totalQty: number;
      totalPaise: number;
      forMembers: Array<{ firstName: string; qty: number }>;
    }
  >();

  for (const item of activeItems) {
    const existing = consolidatedMap.get(item.catalog_item_id);
    if (existing) {
      existing.totalQty += item.qty;
      existing.totalPaise += item.qty * item.unit_price_paise;
      const fm = existing.forMembers.find((f) => f.firstName === item.member_first_name);
      if (fm) fm.qty += item.qty;
      else existing.forMembers.push({ firstName: item.member_first_name, qty: item.qty });
    } else {
      consolidatedMap.set(item.catalog_item_id, {
        catalogItemId: item.catalog_item_id,
        name: item.name,
        packSize: item.pack_size,
        totalQty: item.qty,
        totalPaise: item.qty * item.unit_price_paise,
        forMembers: [{ firstName: item.member_first_name, qty: item.qty }],
      });
    }
  }

  let parsedBillCheck: BillCheckResult | null = null;
  if (circle.bill_check_json) {
    try {
      parsedBillCheck = JSON.parse(circle.bill_check_json) as BillCheckResult;
    } catch {
      parsedBillCheck = null;
    }
  }

  return {
    id: circle.id,
    hostId: circle.host_id,
    title: circle.title,
    locality: circle.locality,
    platform: circle.platform,
    platformLabel: BRAND_CONFIG.platforms[circle.platform].label,
    status: circle.status,
    thresholdPaise: circle.threshold_paise,
    totalPaise,
    shortfallPaise,
    deliveryFeePaise: circle.delivery_fee_paise,
    smallCartFeePaise: circle.small_cart_fee_paise,
    radiusMeters: circle.radius_meters,
    womenSafetyOnly: Boolean(circle.women_safety_only),
    closesAt: circle.closes_at,
    orderedAt: circle.ordered_at,
    deliveredAt: circle.delivered_at,
    autoConfirmAt: circle.auto_confirm_at,
    billImageUrl: circle.bill_image_url,
    billCheck: parsedBillCheck,
    pickupLandmark: viewerIsMember ? circle.pickup_landmark : `Public spot in ${circle.locality}`,
    pickupLocation: viewerIsMember
      ? { lat: circle.pickup_lat, lng: circle.pickup_lng }
      : { lat: approxCoord(circle.pickup_lat), lng: approxCoord(circle.pickup_lng) },
    pickupAnalysis: viewerIsMember ? pickupAnalysis : null,
    viewerIsMember,
    readyCheck: {
      checkedInCount,
      totalMembers: members.length,
      satisfied: isReadyCheckSatisfied(checkedInCount, members.length),
      ratio: members.length > 0 ? checkedInCount / members.length : 0,
    },
    handoverCheck: {
      confirmedCount,
      totalMembers: members.length,
      openDisputesCount: openDisputes.filter((d) => d.status === "open").length,
      satisfied: isHandoverConfirmed(
        confirmedCount,
        members.length,
        Date.now(),
        circle.auto_confirm_at ? new Date(circle.auto_confirm_at).getTime() : null,
        openDisputes.filter((d) => d.status === "open").length
      ),
    },
    gapFiller: shortfallPaise > 0 ? suggestGapFiller(shortfallPaise) : null,
    members: members.map((m) => {
      const split = feeBreakdown.find((f) => f.memberId === m.user_id);
      return {
        userId: m.user_id,
        firstName: m.first_name ?? "Neighbour",
        role: m.role,
        trustScore: m.trust_score ?? 90,
        reliablePayerBadge: Boolean(m.reliable_payer_badge),
        onTimePickupBadge: Boolean(m.on_time_pickup_badge),
        checkedInAt: m.checked_in_at,
        checkInMethod: m.check_in_method,
        confirmedHandoverAt: m.confirmed_handover_at,
        subtotalPaise: split?.subtotalPaise ?? 0,
        feeSharePaise: split?.feeSharePaise ?? 0,
        savedPaise: split?.savedPaise ?? 0,
        lockedPaise: getAccountBalance(db, userLockedAccount(m.user_id)),
        // Protect member home coordinates for non-members
        lat: viewerIsMember ? m.member_lat : approxCoord(m.member_lat),
        lng: viewerIsMember ? m.member_lng : approxCoord(m.member_lng),
      };
    }),
    items: items.map((i) => ({
      id: i.id,
      memberId: i.member_id,
      memberFirstName: i.member_first_name,
      catalogItemId: i.catalog_item_id,
      name: i.name,
      packSize: i.pack_size,
      qty: i.qty,
      unitPricePaise: i.unit_price_paise,
      totalPaise: i.qty * i.unit_price_paise,
      status: i.status,
      updatedAt: i.updated_at,
    })),
    consolidatedChecklist: Array.from(consolidatedMap.values()),
    takeovers: takeovers.map((t) => ({
      id: t.id,
      basketItemId: t.basket_item_id,
      itemName: t.item_name,
      packSize: t.pack_size,
      qty: t.qty,
      originalMemberId: t.original_member_id,
      originalFirstName: t.original_first_name,
      claimedByMemberId: t.claimed_by_member_id,
      realCostPaise: t.real_cost_paise,
      expiresAt: t.expires_at,
      status: t.status,
    })),
    disputes: openDisputes.map((d) => ({
      id: d.id,
      basketItemId: d.basket_item_id,
      raisedByUserId: d.raised_by_user_id,
      raisedByName: d.raised_by_name,
      reason: d.reason,
      photoDataUrl: d.photo_data_url,
      status: d.status,
      resolutionNote: d.resolution_note,
      createdAt: d.created_at,
    })),
    messages: viewerIsMember
      ? messages.map((m) => ({
          id: m.id,
          userId: m.user_id,
          firstName: m.first_name,
          body: m.body,
          createdAt: m.created_at,
        }))
      : [],
    hostRewardFeature: {
      enabled: BRAND_CONFIG.featureFlags.hostRewardsEnabled,
      rewardPaise: BRAND_CONFIG.featureFlags.hostRewardCreditsPaise,
    },
  };
}

export function addItemToCircle(
  db: DatabaseSync,
  input: {
    circleId: string;
    userId: string;
    catalogItemId: string;
    qty: number;
    idempotencyKey: string;
  }
) {
  if (input.qty < 1 || input.qty > 10) {
    throw new DomainRuleError("Quantity must be between 1 and 10.");
  }

  const restrictedCheck = isItemRestricted(input.catalogItemId);
  if (restrictedCheck.restricted) {
    throw new DomainRuleError(restrictedCheck.reason ?? "Restricted items are blocked.", 403);
  }

  const catalogItem = CATALOG_ITEMS.find((i) => i.id === input.catalogItemId);
  if (!catalogItem) throw new DomainRuleError("Catalog item not found.", 404);

  runInTransaction(db, () => {
    const circle = db.prepare("SELECT * FROM circles WHERE id = ?").get(input.circleId) as
      | CircleRow
      | undefined;
    if (!circle) throw new DomainRuleError("Circle not found.", 404);
    if (circle.status !== "OPEN" && circle.status !== "READY_CHECK") {
      throw new DomainRuleError(`Cannot add items while circle is ${circle.status}.`);
    }

    const user = db
      .prepare("SELECT id, lat, lng, deleted_at FROM users WHERE id = ?")
      .get(input.userId) as { id: string; lat: number; lng: number; deleted_at: string | null } | undefined;
    if (!user || user.deleted_at) throw new DomainRuleError("User not found.", 404);

    // Ensure membership (auto-join on first item add)
    const existingMember = db
      .prepare("SELECT id FROM circle_members WHERE circle_id = ? AND user_id = ?")
      .get(input.circleId, input.userId) as { id: string } | undefined;

    const nowIso = new Date().toISOString();
    if (!existingMember) {
      db.prepare(
        `INSERT INTO circle_members (id, circle_id, user_id, role, member_lat, member_lng, joined_at)
         VALUES (?, ?, ?, 'member', ?, ?, ?)`
      ).run(`cm_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, input.circleId, input.userId, user.lat, user.lng, nowIso);
    }

    const lockAmountPaise = catalogItem.pricePaise * input.qty;

    // Rule 3: Lock wallet commitment before adding item (idempotent)
    const txRes = postLedgerEntriesTx(db, {
      idempotencyKey: input.idempotencyKey,
      circleId: input.circleId,
      txType: "lock",
      note: `Locked for ${input.qty}x ${catalogItem.name}`,
      postings: buildLockPostings(input.userId, lockAmountPaise),
    });

    if (!txRes.deduplicated) {
      const itemId = `bi_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      db.prepare(
        `INSERT INTO basket_items (id, circle_id, member_id, catalog_item_id, name, pack_size, qty, unit_price_paise, status, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', ?)`
      ).run(
        itemId,
        input.circleId,
        input.userId,
        catalogItem.id,
        catalogItem.name,
        catalogItem.packSize,
        input.qty,
        catalogItem.pricePaise,
        nowIso
      );
    }

    recomputeAndStorePickupPointTx(db, circle);

    // Auto-transition OPEN -> READY_CHECK when threshold is met
    const newTotal = getCircleTotalPaise(db, input.circleId);
    if (circle.status === "OPEN" && newTotal >= circle.threshold_paise) {
      assertCircleTransition("OPEN", "READY_CHECK", {
        totalMembers: 1,
        checkedInMembers: 0,
        confirmedMembers: 0,
        openDisputesCount: 0,
        totalBasketPaise: newTotal,
        thresholdPaise: circle.threshold_paise,
        nowMs: Date.now(),
        closesAtMs: new Date(circle.closes_at).getTime(),
      });
      db.prepare("UPDATE circles SET status = 'READY_CHECK' WHERE id = ?").run(input.circleId);
    }
  });

  emitCircleUpdate(input.circleId, "basket_updated");
  return getCircleDetail(db, input.circleId, input.userId);
}

export function cancelBasketItem(
  db: DatabaseSync,
  input: {
    circleId: string;
    basketItemId: string;
    userId: string;
    idempotencyKey: string;
  }
) {
  runInTransaction(db, () => {
    const circle = db.prepare("SELECT * FROM circles WHERE id = ?").get(input.circleId) as
      | CircleRow
      | undefined;
    if (!circle) throw new DomainRuleError("Circle not found.", 404);

    const item = db
      .prepare("SELECT * FROM basket_items WHERE id = ? AND circle_id = ?")
      .get(input.basketItemId, input.circleId) as BasketItemRow | undefined;
    if (!item) throw new DomainRuleError("Basket item not found.", 404);
    if (item.member_id !== input.userId) {
      throw new DomainRuleError("You can only cancel your own items.", 403);
    }
    if (item.status !== "active") {
      throw new DomainRuleError("This item has already been cancelled or claimed.");
    }

    const realCostPaise = item.unit_price_paise * item.qty;
    const now = new Date();

    if (circle.status === "OPEN" || circle.status === "READY_CHECK") {
      // Pre-order cancel: remove item, unlock full locked item cost, recalculate
      db.prepare("UPDATE basket_items SET status = 'cancelled_pre', updated_at = ? WHERE id = ?").run(
        now.toISOString(),
        item.id
      );

      postLedgerEntriesTx(db, {
        idempotencyKey: input.idempotencyKey,
        circleId: circle.id,
        txType: "unlock",
        note: `Pre-order cancel refund for ${item.name}`,
        postings: buildUnlockPostings(input.userId, realCostPaise),
      });

      const newTotal = getCircleTotalPaise(db, circle.id);
      if (circle.status === "READY_CHECK" && newTotal < circle.threshold_paise) {
        db.prepare("UPDATE circles SET status = 'OPEN' WHERE id = ?").run(circle.id);
      }
      return;
    }

    if (circle.status === "ORDERED") {
      // Rule 4: Post-order late cancel deducts REAL COST of that item only (not full wallet balance)
      // and creates a 5-minute "Up for grabs" offer.
      db.prepare("UPDATE basket_items SET status = 'up_for_grabs', updated_at = ? WHERE id = ?").run(
        now.toISOString(),
        item.id
      );

      postLedgerEntriesTx(db, {
        idempotencyKey: input.idempotencyKey,
        circleId: circle.id,
        txType: "late_cancel_deduct",
        note: `Post-order late cancel real cost for ${item.name}`,
        postings: buildLateCancelDeductionPostings(input.userId, circle.id, realCostPaise),
      });

      const expiresAt = new Date(
        now.getTime() + BRAND_CONFIG.takeoverWindowMinutes * 60_000
      ).toISOString();
      db.prepare(
        `INSERT INTO takeover_offers (id, basket_item_id, circle_id, original_member_id, real_cost_paise, expires_at, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 'open', ?)`
      ).run(
        `to_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        item.id,
        circle.id,
        input.userId,
        realCostPaise,
        expiresAt,
        now.toISOString()
      );
      return;
    }

    throw new DomainRuleError(`Items cannot be cancelled when circle is ${circle.status}.`);
  });

  emitCircleUpdate(input.circleId, "item_cancelled");
  return getCircleDetail(db, input.circleId, input.userId);
}

export function claimTakeoverOffer(
  db: DatabaseSync,
  input: {
    offerId: string;
    claimerUserId: string;
    idempotencyKey: string;
    nowMs?: number;
  }
) {
  const nowMs = input.nowMs ?? Date.now();
  const circleId = runInTransaction(db, () => {
    const offer = db.prepare("SELECT * FROM takeover_offers WHERE id = ?").get(input.offerId) as
      | TakeoverRow
      | undefined;
    if (!offer) throw new DomainRuleError("Take-over offer not found.", 404);
    if (offer.original_member_id === input.claimerUserId) {
      throw new DomainRuleError("Original member cannot claim their own dropped item.");
    }
    if (new Date(offer.expires_at).getTime() <= nowMs) {
      throw new DomainRuleError("This 5-minute up-for-grabs window has expired.", 409);
    }

    // Atomic compare-and-set so concurrent claimants cannot both succeed
    const updateRes = db
      .prepare(
        "UPDATE takeover_offers SET status = 'claimed', claimed_by_member_id = ? WHERE id = ? AND status = 'open'"
      )
      .run(input.claimerUserId, offer.id);

    if (Number(updateRes.changes) !== 1) {
      throw new DomainRuleError("Too late! Another member already claimed this item.", 409);
    }

    const circle = db.prepare("SELECT * FROM circles WHERE id = ?").get(offer.circle_id) as unknown as CircleRow;

    // Ensure claimer is registered in circle_members
    const existingMember = db
      .prepare("SELECT id FROM circle_members WHERE circle_id = ? AND user_id = ?")
      .get(circle.id, input.claimerUserId) as { id: string } | undefined;
    if (!existingMember) {
      const u = db.prepare("SELECT lat, lng FROM users WHERE id = ?").get(input.claimerUserId) as {
        lat: number;
        lng: number;
      };
      db.prepare(
        "INSERT INTO circle_members (id, circle_id, user_id, role, member_lat, member_lng, joined_at) VALUES (?, ?, ?, 'member', ?, ?, ?)"
      ).run(`cm_${Date.now()}`, circle.id, input.claimerUserId, u.lat, u.lng, new Date(nowMs).toISOString());
    }

    const otherContributors = db
      .prepare(
        `SELECT DISTINCT member_id FROM basket_items
         WHERE circle_id = ? AND status IN ('active', 'claimed') AND member_id != ?`
      )
      .all(circle.id, offer.original_member_id) as Array<{ member_id: string }>;

    const { claimPostings, splitPostings } = buildTakeoverClaimPostings(
      input.claimerUserId,
      circle.host_id,
      circle.id,
      offer.real_cost_paise,
      otherContributors.map((c) => c.member_id)
    );

    postLedgerEntriesTx(db, {
      idempotencyKey: `${input.idempotencyKey}:claim`,
      circleId: circle.id,
      txType: "takeover_claim",
      note: "Claimed up-for-grabs item",
      postings: claimPostings,
    });

    postLedgerEntriesTx(db, {
      idempotencyKey: `${input.idempotencyKey}:split`,
      circleId: circle.id,
      txType: "late_cancel_split_credit",
      note: "Late-cancel cost split among other contributors",
      postings: splitPostings,
      enforceUserNonNegative: false,
    });

    db.prepare("UPDATE basket_items SET status = 'claimed', member_id = ?, updated_at = ? WHERE id = ?").run(
      input.claimerUserId,
      new Date(nowMs).toISOString(),
      offer.basket_item_id
    );

    return circle.id;
  });

  emitCircleUpdate(circleId, "takeover_claimed");
  return getCircleDetail(db, circleId, input.claimerUserId);
}

export function checkInReady(
  db: DatabaseSync,
  input: {
    circleId: string;
    userId: string;
    lat?: number;
    lng?: number;
    method: "gps" | "manual";
  }
) {
  runInTransaction(db, () => {
    const circle = db.prepare("SELECT * FROM circles WHERE id = ?").get(input.circleId) as
      | CircleRow
      | undefined;
    if (!circle) throw new DomainRuleError("Circle not found.", 404);
    if (circle.status !== "READY_CHECK" && circle.status !== "OPEN") {
      throw new DomainRuleError("Ready check is closed for this circle.");
    }

    const member = db
      .prepare("SELECT * FROM circle_members WHERE circle_id = ? AND user_id = ? AND status = 'active'")
      .get(input.circleId, input.userId) as MemberRow | undefined;
    if (!member) throw new DomainRuleError("Join the circle before checking in.", 403);

    if (input.method === "gps") {
      const point: GeoPoint = {
        lat: input.lat ?? member.member_lat,
        lng: input.lng ?? member.member_lng,
      };
      const dist = haversineMeters(point, { lat: circle.pickup_lat, lng: circle.pickup_lng });
      if (dist > BRAND_CONFIG.geofenceReadyMeters) {
        throw new DomainRuleError(
          `GPS shows ${Math.round(dist)} m away (limit ${BRAND_CONFIG.geofenceReadyMeters} m). Move closer or use the manual "I'm here" fallback if GPS drifts indoors.`
        );
      }
    }

    db.prepare(
      "UPDATE circle_members SET checked_in_at = ?, check_in_method = ? WHERE id = ?"
    ).run(new Date().toISOString(), input.method, member.id);
  });

  emitCircleUpdate(input.circleId, "member_checked_in");
  return getCircleDetail(db, input.circleId, input.userId);
}

export function placeOrderHost(db: DatabaseSync, input: { circleId: string; hostUserId: string }) {
  runInTransaction(db, () => {
    const circle = db.prepare("SELECT * FROM circles WHERE id = ?").get(input.circleId) as
      | CircleRow
      | undefined;
    if (!circle) throw new DomainRuleError("Circle not found.", 404);
    if (circle.host_id !== input.hostUserId) {
      throw new DomainRuleError("Only the circle host can place the order.", 403);
    }

    const members = db
      .prepare("SELECT checked_in_at FROM circle_members WHERE circle_id = ? AND status = 'active'")
      .all(circle.id) as Array<{ checked_in_at: string | null }>;
    const totalBasketPaise = getCircleTotalPaise(db, circle.id);

    assertCircleTransition(circle.status, "ORDERED", {
      totalMembers: members.length,
      checkedInMembers: members.filter((m) => Boolean(m.checked_in_at)).length,
      confirmedMembers: 0,
      openDisputesCount: 0,
      totalBasketPaise,
      thresholdPaise: circle.threshold_paise,
      nowMs: Date.now(),
      closesAtMs: new Date(circle.closes_at).getTime(),
    });

    db.prepare("UPDATE circles SET status = 'ORDERED', ordered_at = ? WHERE id = ?").run(
      new Date().toISOString(),
      circle.id
    );
  });

  emitCircleUpdate(input.circleId, "order_placed");
  return getCircleDetail(db, input.circleId, input.hostUserId);
}

export async function uploadBillAndMarkReceived(
  db: DatabaseSync,
  input: {
    circleId: string;
    hostUserId: string;
    billImageDataUrl: string;
  }
) {
  const circle = db.prepare("SELECT * FROM circles WHERE id = ?").get(input.circleId) as
    | CircleRow
    | undefined;
  if (!circle) throw new DomainRuleError("Circle not found.", 404);
  if (circle.host_id !== input.hostUserId) {
    throw new DomainRuleError("Only the host can upload the bill and mark received.", 403);
  }
  if (circle.status !== "ORDERED") {
    throw new DomainRuleError(`Circle must be ORDERED before marking received (currently ${circle.status}).`);
  }

  const activeItems = db
    .prepare(
      "SELECT name, qty, unit_price_paise FROM basket_items WHERE circle_id = ? AND status IN ('active', 'claimed')"
    )
    .all(circle.id) as Array<{ name: string; qty: number; unit_price_paise: number }>;

  const billCheck = await billCheckProvider.verifyBillScreenshot({
    imageDataUrl: input.billImageDataUrl,
    expectedItems: activeItems.map((i) => ({
      name: i.name,
      qty: i.qty,
      totalPaise: i.qty * i.unit_price_paise,
    })),
  });

  runInTransaction(db, () => {
    const fresh = db.prepare("SELECT * FROM circles WHERE id = ?").get(input.circleId) as unknown as CircleRow;
    const now = new Date();
    const autoConfirmAt = new Date(
      now.getTime() + BRAND_CONFIG.handoverAutoConfirmHours * 3_600_000
    ).toISOString();

    const baseCtx = {
      totalMembers: 1,
      checkedInMembers: 1,
      confirmedMembers: 0,
      openDisputesCount: 0,
      totalBasketPaise: getCircleTotalPaise(db, fresh.id),
      thresholdPaise: fresh.threshold_paise,
      nowMs: now.getTime(),
      closesAtMs: new Date(fresh.closes_at).getTime(),
    };

    assertCircleTransition(fresh.status, "DELIVERED", baseCtx);
    assertCircleTransition("DELIVERED", "CONFIRMING", baseCtx);

    db.prepare(
      `UPDATE circles
       SET status = 'CONFIRMING', delivered_at = ?, auto_confirm_at = ?, bill_image_url = ?, bill_check_json = ?
       WHERE id = ?`
    ).run(
      now.toISOString(),
      autoConfirmAt,
      input.billImageDataUrl,
      JSON.stringify(billCheck),
      fresh.id
    );
  });

  emitCircleUpdate(input.circleId, "order_delivered");
  return getCircleDetail(db, input.circleId, input.hostUserId);
}

function settleClosedCircleTx(db: DatabaseSync, circle: CircleRow, nowMs: number): void {
  const members = db
    .prepare(
      "SELECT user_id, confirmed_handover_at FROM circle_members WHERE circle_id = ? AND status = 'active'"
    )
    .all(circle.id) as Array<{ user_id: string; confirmed_handover_at: string | null }>;

  const openDisputes = db
    .prepare("SELECT COUNT(*) AS cnt FROM disputes WHERE circle_id = ? AND status = 'open'")
    .get(circle.id) as { cnt: number };

  assertCircleTransition(circle.status, "CLOSED", {
    totalMembers: members.length,
    checkedInMembers: members.length,
    confirmedMembers: members.filter((m) => Boolean(m.confirmed_handover_at)).length,
    openDisputesCount: Number(openDisputes.cnt),
    totalBasketPaise: getCircleTotalPaise(db, circle.id),
    thresholdPaise: circle.threshold_paise,
    nowMs,
    closesAtMs: new Date(circle.closes_at).getTime(),
    autoConfirmAtMs: circle.auto_confirm_at ? new Date(circle.auto_confirm_at).getTime() : null,
  });

  // Compute each member's owed amount (active items that were not late-cancelled)
  const items = db
    .prepare(
      "SELECT member_id, qty, unit_price_paise FROM basket_items WHERE circle_id = ? AND status = 'active'"
    )
    .all(circle.id) as Array<{ member_id: string; qty: number; unit_price_paise: number }>;

  const owedByUser = new Map<string, number>();
  for (const it of items) {
    owedByUser.set(it.member_id, (owedByUser.get(it.member_id) ?? 0) + it.qty * it.unit_price_paise);
  }

  const memberCharges = Array.from(owedByUser.entries()).map(([userId, owedPaise]) => ({
    userId,
    lockedPaise: Math.min(owedPaise, getAccountBalance(db, userLockedAccount(userId))),
    finalOwedPaise: owedPaise,
  }));

  const settlementPostings = buildHostSettlementPostings(circle.host_id, memberCharges);
  if (settlementPostings.length > 0) {
    postLedgerEntriesTx(db, {
      idempotencyKey: `settle:${circle.id}`,
      circleId: circle.id,
      txType: "host_settlement",
      note: `Handover confirmed settlement for ${circle.title}`,
      postings: settlementPostings,
    });
  }

  // Rule 14: Feature-flagged host reward credit
  if (
    BRAND_CONFIG.featureFlags.hostRewardsEnabled &&
    BRAND_CONFIG.featureFlags.hostRewardCreditsPaise > 0
  ) {
    postLedgerEntriesTx(db, {
      idempotencyKey: `reward:${circle.id}`,
      circleId: circle.id,
      txType: "host_reward",
      note: `Host stewardship credit (${circle.title})`,
      postings: buildHostRewardPostings(
        circle.host_id,
        BRAND_CONFIG.featureFlags.hostRewardCreditsPaise
      ),
      enforceUserNonNegative: false,
    });
  }

  db.prepare("UPDATE circles SET status = 'CLOSED' WHERE id = ?").run(circle.id);
}

export function confirmHandoverMember(
  db: DatabaseSync,
  input: { circleId: string; userId: string }
) {
  runInTransaction(db, () => {
    const circle = db.prepare("SELECT * FROM circles WHERE id = ?").get(input.circleId) as
      | CircleRow
      | undefined;
    if (!circle) throw new DomainRuleError("Circle not found.", 404);
    if (circle.status !== "CONFIRMING") {
      throw new DomainRuleError("Handover confirmation is only open after delivery.");
    }

    const member = db
      .prepare("SELECT id FROM circle_members WHERE circle_id = ? AND user_id = ? AND status = 'active'")
      .get(circle.id, input.userId) as { id: string } | undefined;
    if (!member) throw new DomainRuleError("Only circle members can confirm handover.", 403);

    db.prepare("UPDATE circle_members SET confirmed_handover_at = ? WHERE id = ?").run(
      new Date().toISOString(),
      member.id
    );

    const members = db
      .prepare(
        "SELECT confirmed_handover_at FROM circle_members WHERE circle_id = ? AND status = 'active'"
      )
      .all(circle.id) as Array<{ confirmed_handover_at: string | null }>;
    const openDisputes = db
      .prepare("SELECT COUNT(*) AS cnt FROM disputes WHERE circle_id = ? AND status = 'open'")
      .get(circle.id) as { cnt: number };

    const confirmedCount = members.filter((m) => Boolean(m.confirmed_handover_at)).length;
    if (
      isHandoverConfirmed(
        confirmedCount,
        members.length,
        Date.now(),
        circle.auto_confirm_at ? new Date(circle.auto_confirm_at).getTime() : null,
        Number(openDisputes.cnt)
      )
    ) {
      settleClosedCircleTx(db, circle, Date.now());
    }
  });

  emitCircleUpdate(input.circleId, "handover_confirmed");
  return getCircleDetail(db, input.circleId, input.userId);
}

export function raiseDispute(
  db: DatabaseSync,
  input: {
    circleId: string;
    basketItemId?: string | null;
    userId: string;
    reason: string;
    photoDataUrl?: string | null;
  }
) {
  const disputeId = runInTransaction(db, () => {
    const circle = db.prepare("SELECT * FROM circles WHERE id = ?").get(input.circleId) as
      | CircleRow
      | undefined;
    if (!circle) throw new DomainRuleError("Circle not found.", 404);
    if (circle.status !== "CONFIRMING" && circle.status !== "DELIVERED" && circle.status !== "ORDERED") {
      throw new DomainRuleError("Disputes can only be raised during active delivery or confirmation.");
    }

    const id = `disp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    db.prepare(
      `INSERT INTO disputes (id, circle_id, basket_item_id, raised_by_user_id, reason, photo_data_url, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'open', ?)`
    ).run(
      id,
      input.circleId,
      input.basketItemId ?? null,
      input.userId,
      input.reason.trim(),
      input.photoDataUrl ?? null,
      new Date().toISOString()
    );
    return id;
  });

  emitCircleUpdate(input.circleId, "dispute_opened");
  return disputeId;
}

export function resolveDispute(
  db: DatabaseSync,
  input: {
    disputeId: string;
    resolution: "resolved_refund" | "dismissed";
    resolutionNote: string;
  }
) {
  const circleId = runInTransaction(db, () => {
    const disp = db.prepare("SELECT * FROM disputes WHERE id = ?").get(input.disputeId) as
      | {
          id: string;
          circle_id: string;
          basket_item_id: string | null;
          raised_by_user_id: string;
          status: string;
        }
      | undefined;
    if (!disp) throw new DomainRuleError("Dispute not found.", 404);
    if (disp.status !== "open") throw new DomainRuleError("Dispute already resolved.");

    db.prepare("UPDATE disputes SET status = ?, resolution_note = ? WHERE id = ?").run(
      input.resolution,
      input.resolutionNote.trim(),
      disp.id
    );

    if (input.resolution === "resolved_refund" && disp.basket_item_id) {
      const item = db
        .prepare("SELECT * FROM basket_items WHERE id = ?")
        .get(disp.basket_item_id) as BasketItemRow | undefined;
      if (item && item.status === "active") {
        const amt = item.unit_price_paise * item.qty;
        db.prepare("UPDATE basket_items SET status = 'cancelled_pre', updated_at = ? WHERE id = ?").run(
          new Date().toISOString(),
          item.id
        );
        postLedgerEntriesTx(db, {
          idempotencyKey: `dispute_refund:${disp.id}`,
          circleId: disp.circle_id,
          txType: "refund",
          note: `Dispute refund: ${input.resolutionNote}`,
          postings: buildUnlockPostings(disp.raised_by_user_id, amt),
        });
      }
    }

    return disp.circle_id;
  });

  emitCircleUpdate(circleId, "dispute_resolved");
  return { ok: true };
}

export function postCircleMessage(
  db: DatabaseSync,
  input: { circleId: string; userId: string; body: string }
) {
  const allowed = checkChatRateLimit(
    input.userId,
    BRAND_CONFIG.chatRateLimitWindowMs,
    BRAND_CONFIG.chatRateLimitMaxMessages
  );
  if (!allowed) {
    throw new DomainRuleError("You are sending messages too fast. Please wait a few seconds.", 429);
  }

  const trimmed = input.body.trim();
  if (!trimmed || trimmed.length > 280) {
    throw new DomainRuleError("Message must be between 1 and 280 characters.");
  }

  const msg = runInTransaction(db, () => {
    const member = db
      .prepare("SELECT id FROM circle_members WHERE circle_id = ? AND user_id = ? AND status = 'active'")
      .get(input.circleId, input.userId) as { id: string } | undefined;
    if (!member) throw new DomainRuleError("Join this circle to chat with neighbours.", 403);

    const id = `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const nowIso = new Date().toISOString();
    db.prepare(
      "INSERT INTO circle_messages (id, circle_id, user_id, body, created_at) VALUES (?, ?, ?, ?, ?)"
    ).run(id, input.circleId, input.userId, trimmed, nowIso);
    return { id, createdAt: nowIso };
  });

  emitCircleUpdate(input.circleId, "chat_message");
  return msg;
}

/**
 * Periodic / on-read sweep for:
 * 1. Expired 5-minute takeover offers -> reimburse host & host keeps item
 * 2. Expired OPEN circles that missed threshold -> EXPIRED -> REFUNDED
 * 3. Overdue CONFIRMING circles past 2-hour auto-confirm timer with 0 open disputes -> CLOSED
 */
export function runSweep(db: DatabaseSync, nowMs: number = Date.now()): void {
  const nowIso = new Date(nowMs).toISOString();

  runInTransaction(db, () => {
    // 1. Expired takeovers
    const expiredOffers = db
      .prepare("SELECT * FROM takeover_offers WHERE status = 'open' AND expires_at <= ?")
      .all(nowIso) as unknown as TakeoverRow[];

    for (const offer of expiredOffers) {
      const res = db
        .prepare("UPDATE takeover_offers SET status = 'expired' WHERE id = ? AND status = 'open'")
        .run(offer.id);
      if (Number(res.changes) !== 1) continue;

      const circle = db.prepare("SELECT host_id FROM circles WHERE id = ?").get(offer.circle_id) as {
        host_id: string;
      };
      db.prepare("UPDATE basket_items SET status = 'unclaimed_host', updated_at = ? WHERE id = ?").run(
        nowIso,
        offer.basket_item_id
      );

      postLedgerEntriesTx(db, {
        idempotencyKey: `takeover_expired:${offer.id}`,
        circleId: offer.circle_id,
        txType: "host_reimbursement",
        note: "Unclaimed late-cancel item reimbursed to host",
        postings: buildUnclaimedHostReimbursementPostings(
          circle.host_id,
          offer.circle_id,
          offer.real_cost_paise
        ),
        enforceUserNonNegative: false,
      });
    }

    // 2. Expired OPEN circles where threshold was missed
    const expiredCircles = db
      .prepare("SELECT * FROM circles WHERE status = 'OPEN' AND closes_at <= ?")
      .all(nowIso) as unknown as CircleRow[];

    for (const c of expiredCircles) {
      const total = getCircleTotalPaise(db, c.id);
      if (total >= c.threshold_paise) continue;

      assertCircleTransition("OPEN", "EXPIRED", {
        totalMembers: 1,
        checkedInMembers: 0,
        confirmedMembers: 0,
        openDisputesCount: 0,
        totalBasketPaise: total,
        thresholdPaise: c.threshold_paise,
        nowMs,
        closesAtMs: new Date(c.closes_at).getTime(),
      });

      const items = db
        .prepare("SELECT id, member_id, qty, unit_price_paise, name FROM basket_items WHERE circle_id = ? AND status = 'active'")
        .all(c.id) as Array<{ id: string; member_id: string; qty: number; unit_price_paise: number; name: string }>;

      for (const it of items) {
        const amt = it.qty * it.unit_price_paise;
        db.prepare("UPDATE basket_items SET status = 'cancelled_pre', updated_at = ? WHERE id = ?").run(
          nowIso,
          it.id
        );
        postLedgerEntriesTx(db, {
          idempotencyKey: `expire_refund:${c.id}:${it.id}`,
          circleId: c.id,
          txType: "refund",
          note: `Auto-refund (threshold missed): ${it.name}`,
          postings: buildUnlockPostings(it.member_id, amt),
        });
      }

      assertCircleTransition("EXPIRED", "REFUNDED", {
        totalMembers: 1,
        checkedInMembers: 0,
        confirmedMembers: 0,
        openDisputesCount: 0,
        totalBasketPaise: 0,
        thresholdPaise: c.threshold_paise,
        nowMs,
        closesAtMs: new Date(c.closes_at).getTime(),
      });

      db.prepare("UPDATE circles SET status = 'REFUNDED' WHERE id = ?").run(c.id);
    }

    // 3. Auto-confirm CONFIRMING circles past 2h window with 0 open disputes
    const confirmingCircles = db
      .prepare(
        "SELECT * FROM circles WHERE status = 'CONFIRMING' AND auto_confirm_at IS NOT NULL AND auto_confirm_at <= ?"
      )
      .all(nowIso) as unknown as CircleRow[];

    for (const c of confirmingCircles) {
      const openDisp = db
        .prepare("SELECT COUNT(*) AS cnt FROM disputes WHERE circle_id = ? AND status = 'open'")
        .get(c.id) as { cnt: number };
      if (Number(openDisp.cnt) === 0) {
        settleClosedCircleTx(db, c, nowMs);
      }
    }
  });
}
