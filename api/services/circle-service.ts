import { BRAND_CONFIG, type QuickCommercePlatform } from "../../shared/brand";
import { CATALOG_ITEMS, isItemRestricted } from "../../shared/catalog";
import {
  buildHostRewardPostings,
  buildHostSettlementPostings,
  buildLateCancelDeductionPostings,
  buildLockPostings,
  buildTakeoverClaimPostings,
  buildUnclaimedHostReimbursementPostings,
  buildUnlockPostings,
  userLockedAccount,
} from "../../shared/ledger";
import { computeFairPickupPoint, haversineMeters, type GeoPoint } from "../../shared/pickup-point";
import { computeProportionalFeeSplit } from "../../shared/fee-split";
import { suggestGapFiller } from "../../shared/knapsack";
import {
  assertCircleTransition,
  isHandoverConfirmed,
  isReadyCheckSatisfied,
  type CircleStatus,
} from "../../shared/state-machine";
import type { BillCheckResult, CircleDetailData, DiscoverCircle } from "../../shared/types";
import type { DbAdapter, DbTx } from "../db";
import { billCheckProvider } from "../providers/ocr";
import { checkChatRateLimit } from "./rate-limit";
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
  return Number((Math.round(val * 350) / 350).toFixed(4));
}

async function getCircleTotalPaise(tx: DbTx, circleId: string): Promise<number> {
  const row = await tx.queryOne<{ total: number | string }>(
    "SELECT COALESCE(SUM(qty * unit_price_paise), 0) AS total FROM basket_items WHERE circle_id = $1 AND status IN ('active', 'claimed')",
    [circleId]
  );
  return Number(row?.total ?? 0);
}

async function recomputeAndStorePickupPointTx(tx: DbTx, circle: CircleRow): Promise<void> {
  const members = await tx.query<{
    memberId: string;
    firstName: string;
    lat: number;
    lng: number;
  }>(
    `SELECT cm.user_id AS "memberId", u.first_name AS "firstName", cm.member_lat AS lat, cm.member_lng AS lng
     FROM circle_members cm
     JOIN users u ON u.id = cm.user_id
     WHERE cm.circle_id = $1 AND cm.status = 'active'`,
    [circle.id]
  );

  if (members.length === 0) return;

  const result = computeFairPickupPoint(
    members.map((m) => ({
      memberId: m.memberId,
      firstName: m.firstName,
      location: { lat: Number(m.lat), lng: Number(m.lng) },
    })),
    { womenSafetyOnly: Boolean(circle.women_safety_only) }
  );

  await tx.execute(
    "UPDATE circles SET pickup_lat = $1, pickup_lng = $2, pickup_landmark = $3 WHERE id = $4",
    [
      result.suggestedLandmark.lat,
      result.suggestedLandmark.lng,
      result.suggestedLandmark.name,
      circle.id,
    ]
  );
}

export async function createCircle(
  db: DbAdapter,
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
): Promise<CircleDetailData> {
  const platformCfg = BRAND_CONFIG.platforms[input.platform];
  if (!platformCfg) throw new DomainRuleError("Unsupported platform.");

  const radius = Math.min(
    BRAND_CONFIG.maxRadiusMeters,
    Math.max(BRAND_CONFIG.minRadiusMeters, input.radiusMeters ?? BRAND_CONFIG.defaultRadiusMeters)
  );
  const windowMin = Math.min(60, Math.max(5, input.windowMinutes ?? 10));
  const threshold = input.thresholdPaise ?? platformCfg.freeDeliveryThresholdPaise;

  const circleId = await db.transaction(async (tx) => {
    const host = await tx.queryOne<{
      id: string;
      first_name: string;
      lat: number;
      lng: number;
      locality: string;
    }>("SELECT id, first_name, lat, lng, locality FROM users WHERE id = $1 AND deleted_at IS NULL", [
      input.hostUserId,
    ]);
    if (!host) throw new DomainRuleError("Host user not found.", 404);

    const pickup = computeFairPickupPoint(
      [
        {
          memberId: host.id,
          firstName: host.first_name,
          location: { lat: Number(host.lat), lng: Number(host.lng) },
        },
      ],
      { womenSafetyOnly: Boolean(input.womenSafetyOnly) }
    );

    const now = new Date();
    const closesAt = new Date(now.getTime() + windowMin * 60_000).toISOString();
    const id = `cir_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

    await tx.execute(
      `INSERT INTO circles (
        id, host_id, title, locality, platform, threshold_paise, delivery_fee_paise, small_cart_fee_paise,
        status, radius_meters, center_lat, center_lng, pickup_lat, pickup_lng, pickup_landmark,
        women_safety_only, closes_at, created_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'OPEN', $9, $10, $11, $12, $13, $14, $15, $16, $17)`,
      [
        id,
        host.id,
        input.title.trim(),
        input.locality.trim() || host.locality,
        input.platform,
        threshold,
        platformCfg.typicalDeliveryFeePaise,
        platformCfg.smallCartFeePaise,
        radius,
        Number(host.lat),
        Number(host.lng),
        pickup.suggestedLandmark.lat,
        pickup.suggestedLandmark.lng,
        pickup.suggestedLandmark.name,
        input.womenSafetyOnly ? 1 : 0,
        closesAt,
        now.toISOString(),
      ]
    );

    await tx.execute(
      `INSERT INTO circle_members (id, circle_id, user_id, role, member_lat, member_lng, joined_at)
       VALUES ($1, $2, $3, 'host', $4, $5, $6)`,
      [`cm_${Date.now()}`, id, host.id, Number(host.lat), Number(host.lng), now.toISOString()]
    );

    return id;
  });

  return getCircleDetail(db, circleId, input.hostUserId);
}

export async function listNearbyCircles(
  db: DbAdapter,
  params: {
    lat: number;
    lng: number;
    radiusMeters: number;
    viewerUserId?: string;
    womenSafetyOnly?: boolean;
  }
): Promise<DiscoverCircle[]> {
  await runSweep(db, Date.now());

  const rows = await db.query<CircleRow & { host_first_name: string; host_trust_score: number }>(
    `SELECT c.*, u.first_name AS host_first_name, u.trust_score AS host_trust_score
     FROM circles c
     JOIN users u ON u.id = c.host_id
     WHERE c.status NOT IN ('CLOSED', 'REFUNDED')
     ORDER BY c.created_at DESC`
  );

  const viewerMembershipIds = new Set<string>();
  if (params.viewerUserId) {
    const joined = await db.query<{ circle_id: string }>(
      "SELECT circle_id FROM circle_members WHERE user_id = $1 AND status = 'active'",
      [params.viewerUserId]
    );
    joined.forEach((j) => viewerMembershipIds.add(j.circle_id));
  }

  const out: DiscoverCircle[] = [];
  for (const c of rows) {
    if (params.womenSafetyOnly && !c.women_safety_only) continue;
    const distRaw = haversineMeters(
      { lat: params.lat, lng: params.lng },
      { lat: Number(c.center_lat), lng: Number(c.center_lng) }
    );
    if (distRaw > Math.max(params.radiusMeters, Number(c.radius_meters))) continue;

    const totalPaise = await getCircleTotalPaise(db, c.id);
    const memberCountRow = await db.queryOne<{ cnt: number | string }>(
      "SELECT COUNT(*) AS cnt FROM circle_members WHERE circle_id = $1 AND status = 'active'",
      [c.id]
    );
    const isMember = viewerMembershipIds.has(c.id);

    out.push({
      id: c.id,
      title: c.title,
      locality: c.locality,
      platform: c.platform,
      platformLabel: BRAND_CONFIG.platforms[c.platform].label,
      status: c.status,
      thresholdPaise: Number(c.threshold_paise),
      totalPaise,
      memberCount: Number(memberCountRow?.cnt ?? 0),
      radiusMeters: Number(c.radius_meters),
      distanceMeters: Math.round(distRaw),
      womenSafetyOnly: Boolean(c.women_safety_only),
      hostFirstName: c.host_first_name,
      hostTrustScore: Number(c.host_trust_score),
      closesAt: c.closes_at,
      pickupLandmark: isMember ? c.pickup_landmark : `Near ${c.locality} public pickup spot`,
      centerLat: isMember ? Number(c.center_lat) : approxCoord(Number(c.center_lat)),
      centerLng: isMember ? Number(c.center_lng) : approxCoord(Number(c.center_lng)),
      isMember,
    });
  }

  return out;
}

export async function getCircleDetail(
  db: DbAdapter,
  circleId: string,
  viewerUserId?: string
): Promise<CircleDetailData> {
  await runSweep(db, Date.now());

  const circle = await db.queryOne<CircleRow>("SELECT * FROM circles WHERE id = $1", [circleId]);
  if (!circle) throw new DomainRuleError("Circle not found.", 404);

  const members = await db.query<MemberRow>(
    `SELECT cm.*, u.first_name, u.trust_score, u.reliable_payer_badge, u.on_time_pickup_badge
     FROM circle_members cm
     JOIN users u ON u.id = cm.user_id
     WHERE cm.circle_id = $1 AND cm.status = 'active'
     ORDER BY cm.joined_at ASC`,
    [circleId]
  );

  const items = await db.query<BasketItemRow & { member_first_name: string }>(
    `SELECT bi.*, u.first_name AS member_first_name
     FROM basket_items bi
     JOIN users u ON u.id = bi.member_id
     WHERE bi.circle_id = $1
     ORDER BY bi.updated_at ASC`,
    [circleId]
  );

  const takeovers = await db.query<
    TakeoverRow & { item_name: string; pack_size: string; qty: number; original_first_name: string }
  >(
    `SELECT t.*, bi.name AS item_name, bi.pack_size, bi.qty, u.first_name AS original_first_name
     FROM takeover_offers t
     JOIN basket_items bi ON bi.id = t.basket_item_id
     JOIN users u ON u.id = t.original_member_id
     WHERE t.circle_id = $1
     ORDER BY t.created_at DESC`,
    [circleId]
  );

  const openDisputes = await db.query<{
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
  }>(
    `SELECT d.*, u.first_name AS raised_by_name
     FROM disputes d
     JOIN users u ON u.id = d.raised_by_user_id
     WHERE d.circle_id = $1
     ORDER BY d.created_at DESC`,
    [circleId]
  );

  const messages = await db.query<{
    id: string;
    user_id: string;
    first_name: string;
    body: string;
    created_at: string;
  }>(
    `SELECT m.id, m.user_id, u.first_name, m.body, m.created_at
     FROM circle_messages m
     JOIN users u ON u.id = m.user_id
     WHERE m.circle_id = $1
     ORDER BY m.created_at ASC
     LIMIT 60`,
    [circleId]
  );

  const viewerIsMember = Boolean(viewerUserId && members.some((m) => m.user_id === viewerUserId));

  const activeItems = items.filter((i) => i.status === "active" || i.status === "claimed");
  const totalPaise = activeItems.reduce(
    (s, i) => s + Number(i.qty) * Number(i.unit_price_paise),
    0
  );

  const subtotalsByMember = members.map((m) => ({
    memberId: m.user_id,
    subtotalPaise: activeItems
      .filter((i) => i.member_id === m.user_id)
      .reduce((s, i) => s + Number(i.qty) * Number(i.unit_price_paise), 0),
  }));

  const feeBreakdown = computeProportionalFeeSplit(subtotalsByMember, {
    pooledFeePaise: Number(circle.delivery_fee_paise) + Number(circle.small_cart_fee_paise),
    soloDeliveryFeePaise: Number(circle.delivery_fee_paise),
    soloSmallCartFeePaise: Number(circle.small_cart_fee_paise),
    thresholdPaise: Number(circle.threshold_paise),
  });

  const pickupAnalysis =
    members.length > 0
      ? computeFairPickupPoint(
          members.map((m) => ({
            memberId: m.user_id,
            firstName: m.first_name ?? "Neighbour",
            location: { lat: Number(m.member_lat), lng: Number(m.member_lng) },
          })),
          { womenSafetyOnly: Boolean(circle.women_safety_only) }
        )
      : null;

  const checkedInCount = members.filter((m) => Boolean(m.checked_in_at)).length;
  const confirmedCount = members.filter((m) => Boolean(m.confirmed_handover_at)).length;
  const shortfallPaise = Math.max(0, Number(circle.threshold_paise) - totalPaise);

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
    const qty = Number(item.qty);
    const linePaise = qty * Number(item.unit_price_paise);
    const existing = consolidatedMap.get(item.catalog_item_id);
    if (existing) {
      existing.totalQty += qty;
      existing.totalPaise += linePaise;
      const fm = existing.forMembers.find((f) => f.firstName === item.member_first_name);
      if (fm) fm.qty += qty;
      else existing.forMembers.push({ firstName: item.member_first_name, qty });
    } else {
      consolidatedMap.set(item.catalog_item_id, {
        catalogItemId: item.catalog_item_id,
        name: item.name,
        packSize: item.pack_size,
        totalQty: qty,
        totalPaise: linePaise,
        forMembers: [{ firstName: item.member_first_name, qty }],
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

  const memberSummaries = await Promise.all(
    members.map(async (m) => {
      const split = feeBreakdown.find((f) => f.memberId === m.user_id);
      const lockedPaise = await getAccountBalance(db, userLockedAccount(m.user_id));
      return {
        userId: m.user_id,
        firstName: m.first_name ?? "Neighbour",
        role: m.role,
        trustScore: Number(m.trust_score ?? 90),
        reliablePayerBadge: Boolean(m.reliable_payer_badge),
        onTimePickupBadge: Boolean(m.on_time_pickup_badge),
        checkedInAt: m.checked_in_at,
        checkInMethod: m.check_in_method,
        confirmedHandoverAt: m.confirmed_handover_at,
        subtotalPaise: split?.subtotalPaise ?? 0,
        feeSharePaise: split?.feeSharePaise ?? 0,
        savedPaise: split?.savedPaise ?? 0,
        lockedPaise,
      };
    })
  );

  return {
    id: circle.id,
    hostId: circle.host_id,
    title: circle.title,
    locality: circle.locality,
    platform: circle.platform,
    platformLabel: BRAND_CONFIG.platforms[circle.platform].label,
    status: circle.status,
    thresholdPaise: Number(circle.threshold_paise),
    totalPaise,
    shortfallPaise,
    deliveryFeePaise: Number(circle.delivery_fee_paise),
    smallCartFeePaise: Number(circle.small_cart_fee_paise),
    radiusMeters: Number(circle.radius_meters),
    womenSafetyOnly: Boolean(circle.women_safety_only),
    closesAt: circle.closes_at,
    orderedAt: circle.ordered_at,
    deliveredAt: circle.delivered_at,
    autoConfirmAt: circle.auto_confirm_at,
    billImageUrl: circle.bill_image_url,
    billCheck: parsedBillCheck,
    pickupLandmark: viewerIsMember ? circle.pickup_landmark : `Public spot in ${circle.locality}`,
    pickupLocation: viewerIsMember
      ? { lat: Number(circle.pickup_lat), lng: Number(circle.pickup_lng) }
      : {
          lat: approxCoord(Number(circle.pickup_lat)),
          lng: approxCoord(Number(circle.pickup_lng)),
        },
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
    members: memberSummaries,
    items: items.map((i) => ({
      id: i.id,
      memberId: i.member_id,
      memberFirstName: i.member_first_name,
      catalogItemId: i.catalog_item_id,
      name: i.name,
      packSize: i.pack_size,
      qty: Number(i.qty),
      unitPricePaise: Number(i.unit_price_paise),
      totalPaise: Number(i.qty) * Number(i.unit_price_paise),
      status: i.status,
    })),
    consolidatedChecklist: Array.from(consolidatedMap.values()),
    takeovers: takeovers.map((t) => ({
      id: t.id,
      basketItemId: t.basket_item_id,
      itemName: t.item_name,
      packSize: t.pack_size,
      qty: Number(t.qty),
      originalMemberId: t.original_member_id,
      originalFirstName: t.original_first_name,
      claimedByMemberId: t.claimed_by_member_id,
      realCostPaise: Number(t.real_cost_paise),
      expiresAt: t.expires_at,
      status: t.status,
    })),
    disputes: openDisputes.map((d) => ({
      id: d.id,
      basketItemId: d.basket_item_id,
      raisedByUserId: d.raised_by_user_id,
      raisedByName: d.raised_by_name,
      reason: d.reason,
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

export async function addItemToCircle(
  db: DbAdapter,
  input: {
    circleId: string;
    userId: string;
    catalogItemId: string;
    qty: number;
    idempotencyKey: string;
  }
): Promise<CircleDetailData> {
  if (input.qty < 1 || input.qty > 10) {
    throw new DomainRuleError("Quantity must be between 1 and 10.");
  }

  const restrictedCheck = isItemRestricted(input.catalogItemId);
  if (restrictedCheck.restricted) {
    throw new DomainRuleError(restrictedCheck.reason ?? "Restricted items are blocked.", 403);
  }

  const catalogItem = CATALOG_ITEMS.find((i) => i.id === input.catalogItemId);
  if (!catalogItem) throw new DomainRuleError("Catalog item not found.", 404);

  await db.transaction(async (tx) => {
    const circle = await tx.queryOne<CircleRow>("SELECT * FROM circles WHERE id = $1", [
      input.circleId,
    ]);
    if (!circle) throw new DomainRuleError("Circle not found.", 404);
    if (circle.status !== "OPEN" && circle.status !== "READY_CHECK") {
      throw new DomainRuleError(`Cannot add items while circle is ${circle.status}.`);
    }

    const user = await tx.queryOne<{
      id: string;
      lat: number;
      lng: number;
      deleted_at: string | null;
    }>("SELECT id, lat, lng, deleted_at FROM users WHERE id = $1", [input.userId]);
    if (!user || user.deleted_at) throw new DomainRuleError("User not found.", 404);

    const existingMember = await tx.queryOne<{ id: string }>(
      "SELECT id FROM circle_members WHERE circle_id = $1 AND user_id = $2",
      [input.circleId, input.userId]
    );

    const nowIso = new Date().toISOString();
    if (!existingMember) {
      await tx.execute(
        `INSERT INTO circle_members (id, circle_id, user_id, role, member_lat, member_lng, joined_at)
         VALUES ($1, $2, $3, 'member', $4, $5, $6)`,
        [
          `cm_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          input.circleId,
          input.userId,
          Number(user.lat),
          Number(user.lng),
          nowIso,
        ]
      );
    }

    const lockAmountPaise = catalogItem.pricePaise * input.qty;

    const txRes = await postLedgerEntriesTx(tx, {
      idempotencyKey: input.idempotencyKey,
      circleId: input.circleId,
      txType: "lock",
      note: `Locked for ${input.qty}x ${catalogItem.name}`,
      postings: buildLockPostings(input.userId, lockAmountPaise),
    });

    if (!txRes.deduplicated) {
      const itemId = `bi_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      await tx.execute(
        `INSERT INTO basket_items (id, circle_id, member_id, catalog_item_id, name, pack_size, qty, unit_price_paise, status, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'active', $9)`,
        [
          itemId,
          input.circleId,
          input.userId,
          catalogItem.id,
          catalogItem.name,
          catalogItem.packSize,
          input.qty,
          catalogItem.pricePaise,
          nowIso,
        ]
      );
    }

    await recomputeAndStorePickupPointTx(tx, circle);

    const newTotal = await getCircleTotalPaise(tx, input.circleId);
    if (circle.status === "OPEN" && newTotal >= Number(circle.threshold_paise)) {
      assertCircleTransition("OPEN", "READY_CHECK", {
        totalMembers: 1,
        checkedInMembers: 0,
        confirmedMembers: 0,
        openDisputesCount: 0,
        totalBasketPaise: newTotal,
        thresholdPaise: Number(circle.threshold_paise),
        nowMs: Date.now(),
        closesAtMs: new Date(circle.closes_at).getTime(),
      });
      await tx.execute("UPDATE circles SET status = 'READY_CHECK' WHERE id = $1", [input.circleId]);
    }
  });

  return getCircleDetail(db, input.circleId, input.userId);
}

export async function cancelBasketItem(
  db: DbAdapter,
  input: {
    circleId: string;
    basketItemId: string;
    userId: string;
    idempotencyKey: string;
  }
): Promise<CircleDetailData> {
  await db.transaction(async (tx) => {
    const circle = await tx.queryOne<CircleRow>("SELECT * FROM circles WHERE id = $1", [
      input.circleId,
    ]);
    if (!circle) throw new DomainRuleError("Circle not found.", 404);

    const item = await tx.queryOne<BasketItemRow>(
      "SELECT * FROM basket_items WHERE id = $1 AND circle_id = $2",
      [input.basketItemId, input.circleId]
    );
    if (!item) throw new DomainRuleError("Basket item not found.", 404);
    if (item.member_id !== input.userId) {
      throw new DomainRuleError("You can only cancel your own items.", 403);
    }
    if (item.status !== "active") {
      throw new DomainRuleError("This item has already been cancelled or claimed.");
    }

    const realCostPaise = Number(item.unit_price_paise) * Number(item.qty);
    const now = new Date();

    if (circle.status === "OPEN" || circle.status === "READY_CHECK") {
      await tx.execute("UPDATE basket_items SET status = 'cancelled_pre', updated_at = $1 WHERE id = $2", [
        now.toISOString(),
        item.id,
      ]);

      await postLedgerEntriesTx(tx, {
        idempotencyKey: input.idempotencyKey,
        circleId: circle.id,
        txType: "unlock",
        note: `Pre-order cancel refund for ${item.name}`,
        postings: buildUnlockPostings(input.userId, realCostPaise),
      });

      const newTotal = await getCircleTotalPaise(tx, circle.id);
      if (circle.status === "READY_CHECK" && newTotal < Number(circle.threshold_paise)) {
        await tx.execute("UPDATE circles SET status = 'OPEN' WHERE id = $1", [circle.id]);
      }
      return;
    }

    if (circle.status === "ORDERED") {
      await tx.execute("UPDATE basket_items SET status = 'up_for_grabs', updated_at = $1 WHERE id = $2", [
        now.toISOString(),
        item.id,
      ]);

      await postLedgerEntriesTx(tx, {
        idempotencyKey: input.idempotencyKey,
        circleId: circle.id,
        txType: "late_cancel_deduct",
        note: `Post-order late cancel real cost for ${item.name}`,
        postings: buildLateCancelDeductionPostings(input.userId, circle.id, realCostPaise),
      });

      const expiresAt = new Date(
        now.getTime() + BRAND_CONFIG.takeoverWindowMinutes * 60_000
      ).toISOString();
      await tx.execute(
        `INSERT INTO takeover_offers (id, basket_item_id, circle_id, original_member_id, real_cost_paise, expires_at, status, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, 'open', $7)`,
        [
          `to_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          item.id,
          circle.id,
          input.userId,
          realCostPaise,
          expiresAt,
          now.toISOString(),
        ]
      );
      return;
    }

    throw new DomainRuleError(`Items cannot be cancelled when circle is ${circle.status}.`);
  });

  return getCircleDetail(db, input.circleId, input.userId);
}

export async function claimTakeoverOffer(
  db: DbAdapter,
  input: {
    offerId: string;
    claimerUserId: string;
    idempotencyKey: string;
    nowMs?: number;
  }
): Promise<CircleDetailData> {
  const nowMs = input.nowMs ?? Date.now();
  const circleId = await db.transaction(async (tx) => {
    const offer = await tx.queryOne<TakeoverRow>("SELECT * FROM takeover_offers WHERE id = $1", [
      input.offerId,
    ]);
    if (!offer) throw new DomainRuleError("Take-over offer not found.", 404);
    if (offer.original_member_id === input.claimerUserId) {
      throw new DomainRuleError("Original member cannot claim their own dropped item.");
    }
    if (new Date(offer.expires_at).getTime() <= nowMs) {
      throw new DomainRuleError("This 5-minute up-for-grabs window has expired.", 409);
    }

    // Atomic conditional claim inside transaction: WHERE id = $1 AND status = 'open'
    const updateRes = await tx.execute(
      "UPDATE takeover_offers SET status = 'claimed', claimed_by_member_id = $1 WHERE id = $2 AND status = 'open'",
      [input.claimerUserId, offer.id]
    );

    if (updateRes.changes !== 1) {
      throw new DomainRuleError("Too late! Another member already claimed this item.", 409);
    }

    const circle = (await tx.queryOne<CircleRow>("SELECT * FROM circles WHERE id = $1", [
      offer.circle_id,
    ]))!;

    const existingMember = await tx.queryOne<{ id: string }>(
      "SELECT id FROM circle_members WHERE circle_id = $1 AND user_id = $2",
      [circle.id, input.claimerUserId]
    );
    if (!existingMember) {
      const u = (await tx.queryOne<{ lat: number; lng: number }>(
        "SELECT lat, lng FROM users WHERE id = $1",
        [input.claimerUserId]
      ))!;
      await tx.execute(
        "INSERT INTO circle_members (id, circle_id, user_id, role, member_lat, member_lng, joined_at) VALUES ($1, $2, $3, 'member', $4, $5, $6)",
        [`cm_${Date.now()}`, circle.id, input.claimerUserId, Number(u.lat), Number(u.lng), new Date(nowMs).toISOString()]
      );
    }

    const otherContributors = await tx.query<{ member_id: string }>(
      `SELECT DISTINCT member_id FROM basket_items
       WHERE circle_id = $1 AND status IN ('active', 'claimed') AND member_id != $2`,
      [circle.id, offer.original_member_id]
    );

    const { claimPostings, splitPostings } = buildTakeoverClaimPostings(
      input.claimerUserId,
      circle.host_id,
      circle.id,
      Number(offer.real_cost_paise),
      otherContributors.map((c) => c.member_id)
    );

    await postLedgerEntriesTx(tx, {
      idempotencyKey: `${input.idempotencyKey}:claim`,
      circleId: circle.id,
      txType: "takeover_claim",
      note: "Claimed up-for-grabs item",
      postings: claimPostings,
    });

    await postLedgerEntriesTx(tx, {
      idempotencyKey: `${input.idempotencyKey}:split`,
      circleId: circle.id,
      txType: "late_cancel_split_credit",
      note: "Late-cancel cost split among other contributors",
      postings: splitPostings,
      enforceUserNonNegative: false,
    });

    await tx.execute(
      "UPDATE basket_items SET status = 'claimed', member_id = $1, updated_at = $2 WHERE id = $3",
      [input.claimerUserId, new Date(nowMs).toISOString(), offer.basket_item_id]
    );

    return circle.id;
  });

  return getCircleDetail(db, circleId, input.claimerUserId);
}

export async function checkInReady(
  db: DbAdapter,
  input: {
    circleId: string;
    userId: string;
    lat?: number;
    lng?: number;
    method: "gps" | "manual";
  }
): Promise<CircleDetailData> {
  await db.transaction(async (tx) => {
    const circle = await tx.queryOne<CircleRow>("SELECT * FROM circles WHERE id = $1", [
      input.circleId,
    ]);
    if (!circle) throw new DomainRuleError("Circle not found.", 404);
    if (circle.status !== "READY_CHECK" && circle.status !== "OPEN") {
      throw new DomainRuleError("Ready check is closed for this circle.");
    }

    const member = await tx.queryOne<MemberRow>(
      "SELECT * FROM circle_members WHERE circle_id = $1 AND user_id = $2 AND status = 'active'",
      [input.circleId, input.userId]
    );
    if (!member) throw new DomainRuleError("Join the circle before checking in.", 403);

    if (input.method === "gps") {
      const point: GeoPoint = {
        lat: input.lat ?? Number(member.member_lat),
        lng: input.lng ?? Number(member.member_lng),
      };
      const dist = haversineMeters(point, {
        lat: Number(circle.pickup_lat),
        lng: Number(circle.pickup_lng),
      });
      if (dist > BRAND_CONFIG.geofenceReadyMeters) {
        throw new DomainRuleError(
          `GPS shows ${Math.round(dist)} m away (limit ${BRAND_CONFIG.geofenceReadyMeters} m). Move closer or use the manual "I'm here" fallback if GPS drifts indoors.`
        );
      }
    }

    await tx.execute(
      "UPDATE circle_members SET checked_in_at = $1, check_in_method = $2 WHERE id = $3",
      [new Date().toISOString(), input.method, member.id]
    );
  });

  return getCircleDetail(db, input.circleId, input.userId);
}

export async function placeOrderHost(
  db: DbAdapter,
  input: { circleId: string; hostUserId: string }
): Promise<CircleDetailData> {
  await db.transaction(async (tx) => {
    const circle = await tx.queryOne<CircleRow>("SELECT * FROM circles WHERE id = $1", [
      input.circleId,
    ]);
    if (!circle) throw new DomainRuleError("Circle not found.", 404);
    if (circle.host_id !== input.hostUserId) {
      throw new DomainRuleError("Only the circle host can place the order.", 403);
    }

    const members = await tx.query<{ checked_in_at: string | null }>(
      "SELECT checked_in_at FROM circle_members WHERE circle_id = $1 AND status = 'active'",
      [circle.id]
    );
    const totalBasketPaise = await getCircleTotalPaise(tx, circle.id);

    assertCircleTransition(circle.status, "ORDERED", {
      totalMembers: members.length,
      checkedInMembers: members.filter((m) => Boolean(m.checked_in_at)).length,
      confirmedMembers: 0,
      openDisputesCount: 0,
      totalBasketPaise,
      thresholdPaise: Number(circle.threshold_paise),
      nowMs: Date.now(),
      closesAtMs: new Date(circle.closes_at).getTime(),
    });

    await tx.execute("UPDATE circles SET status = 'ORDERED', ordered_at = $1 WHERE id = $2", [
      new Date().toISOString(),
      circle.id,
    ]);
  });

  return getCircleDetail(db, input.circleId, input.hostUserId);
}

export async function uploadBillAndMarkReceived(
  db: DbAdapter,
  input: {
    circleId: string;
    hostUserId: string;
    billImageDataUrl: string;
  }
): Promise<CircleDetailData> {
  const circle = await db.queryOne<CircleRow>("SELECT * FROM circles WHERE id = $1", [
    input.circleId,
  ]);
  if (!circle) throw new DomainRuleError("Circle not found.", 404);
  if (circle.host_id !== input.hostUserId) {
    throw new DomainRuleError("Only the host can upload the bill and mark received.", 403);
  }
  if (circle.status !== "ORDERED") {
    throw new DomainRuleError(`Circle must be ORDERED before marking received (currently ${circle.status}).`);
  }

  const activeItems = await db.query<{ name: string; qty: number; unit_price_paise: number }>(
    "SELECT name, qty, unit_price_paise FROM basket_items WHERE circle_id = $1 AND status IN ('active', 'claimed')",
    [circle.id]
  );

  const billCheck = await billCheckProvider.verifyBillScreenshot({
    imageDataUrl: input.billImageDataUrl,
    expectedItems: activeItems.map((i) => ({
      name: i.name,
      qty: Number(i.qty),
      totalPaise: Number(i.qty) * Number(i.unit_price_paise),
    })),
  });

  await db.transaction(async (tx) => {
    const fresh = (await tx.queryOne<CircleRow>("SELECT * FROM circles WHERE id = $1", [
      input.circleId,
    ]))!;
    const now = new Date();
    const autoConfirmAt = new Date(
      now.getTime() + BRAND_CONFIG.handoverAutoConfirmHours * 3_600_000
    ).toISOString();

    const baseCtx = {
      totalMembers: 1,
      checkedInMembers: 1,
      confirmedMembers: 0,
      openDisputesCount: 0,
      totalBasketPaise: await getCircleTotalPaise(tx, fresh.id),
      thresholdPaise: Number(fresh.threshold_paise),
      nowMs: now.getTime(),
      closesAtMs: new Date(fresh.closes_at).getTime(),
    };

    assertCircleTransition(fresh.status, "DELIVERED", baseCtx);
    assertCircleTransition("DELIVERED", "CONFIRMING", baseCtx);

    await tx.execute(
      `UPDATE circles
       SET status = 'CONFIRMING', delivered_at = $1, auto_confirm_at = $2, bill_image_url = $3, bill_check_json = $4
       WHERE id = $5`,
      [
        now.toISOString(),
        autoConfirmAt,
        input.billImageDataUrl,
        JSON.stringify(billCheck),
        fresh.id,
      ]
    );
  });

  return getCircleDetail(db, input.circleId, input.hostUserId);
}

async function settleClosedCircleTx(tx: DbTx, circle: CircleRow, nowMs: number): Promise<void> {
  const members = await tx.query<{ user_id: string; confirmed_handover_at: string | null }>(
    "SELECT user_id, confirmed_handover_at FROM circle_members WHERE circle_id = $1 AND status = 'active'",
    [circle.id]
  );

  const openDisputes = await tx.queryOne<{ cnt: number | string }>(
    "SELECT COUNT(*) AS cnt FROM disputes WHERE circle_id = $1 AND status = 'open'",
    [circle.id]
  );

  assertCircleTransition(circle.status, "CLOSED", {
    totalMembers: members.length,
    checkedInMembers: members.length,
    confirmedMembers: members.filter((m) => Boolean(m.confirmed_handover_at)).length,
    openDisputesCount: Number(openDisputes?.cnt ?? 0),
    totalBasketPaise: await getCircleTotalPaise(tx, circle.id),
    thresholdPaise: Number(circle.threshold_paise),
    nowMs,
    closesAtMs: new Date(circle.closes_at).getTime(),
    autoConfirmAtMs: circle.auto_confirm_at ? new Date(circle.auto_confirm_at).getTime() : null,
  });

  const items = await tx.query<{ member_id: string; qty: number; unit_price_paise: number }>(
    "SELECT member_id, qty, unit_price_paise FROM basket_items WHERE circle_id = $1 AND status = 'active'",
    [circle.id]
  );

  const owedByUser = new Map<string, number>();
  for (const it of items) {
    owedByUser.set(
      it.member_id,
      (owedByUser.get(it.member_id) ?? 0) + Number(it.qty) * Number(it.unit_price_paise)
    );
  }

  const memberCharges: Array<{ userId: string; lockedPaise: number; finalOwedPaise: number }> = [];
  for (const [userId, owedPaise] of owedByUser.entries()) {
    const bal = await getAccountBalance(tx, userLockedAccount(userId));
    memberCharges.push({
      userId,
      lockedPaise: Math.min(owedPaise, bal),
      finalOwedPaise: owedPaise,
    });
  }

  const settlementPostings = buildHostSettlementPostings(circle.host_id, memberCharges);
  if (settlementPostings.length > 0) {
    await postLedgerEntriesTx(tx, {
      idempotencyKey: `settle:${circle.id}`,
      circleId: circle.id,
      txType: "host_settlement",
      note: `Handover confirmed settlement for ${circle.title}`,
      postings: settlementPostings,
    });
  }

  if (
    BRAND_CONFIG.featureFlags.hostRewardsEnabled &&
    BRAND_CONFIG.featureFlags.hostRewardCreditsPaise > 0
  ) {
    await postLedgerEntriesTx(tx, {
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

  await tx.execute("UPDATE circles SET status = 'CLOSED' WHERE id = $1", [circle.id]);
}

export async function confirmHandoverMember(
  db: DbAdapter,
  input: { circleId: string; userId: string }
): Promise<CircleDetailData> {
  await db.transaction(async (tx) => {
    const circle = await tx.queryOne<CircleRow>("SELECT * FROM circles WHERE id = $1", [
      input.circleId,
    ]);
    if (!circle) throw new DomainRuleError("Circle not found.", 404);
    if (circle.status !== "CONFIRMING") {
      throw new DomainRuleError("Handover confirmation is only open after delivery.");
    }

    const member = await tx.queryOne<{ id: string }>(
      "SELECT id FROM circle_members WHERE circle_id = $1 AND user_id = $2 AND status = 'active'",
      [circle.id, input.userId]
    );
    if (!member) throw new DomainRuleError("Only circle members can confirm handover.", 403);

    await tx.execute("UPDATE circle_members SET confirmed_handover_at = $1 WHERE id = $2", [
      new Date().toISOString(),
      member.id,
    ]);

    const members = await tx.query<{ confirmed_handover_at: string | null }>(
      "SELECT confirmed_handover_at FROM circle_members WHERE circle_id = $1 AND status = 'active'",
      [circle.id]
    );
    const openDisputes = await tx.queryOne<{ cnt: number | string }>(
      "SELECT COUNT(*) AS cnt FROM disputes WHERE circle_id = $1 AND status = 'open'",
      [circle.id]
    );

    const confirmedCount = members.filter((m) => Boolean(m.confirmed_handover_at)).length;
    if (
      isHandoverConfirmed(
        confirmedCount,
        members.length,
        Date.now(),
        circle.auto_confirm_at ? new Date(circle.auto_confirm_at).getTime() : null,
        Number(openDisputes?.cnt ?? 0)
      )
    ) {
      await settleClosedCircleTx(tx, circle, Date.now());
    }
  });

  return getCircleDetail(db, input.circleId, input.userId);
}

export async function raiseDispute(
  db: DbAdapter,
  input: {
    circleId: string;
    basketItemId?: string | null;
    userId: string;
    reason: string;
    photoDataUrl?: string | null;
  }
): Promise<string> {
  return db.transaction(async (tx) => {
    const circle = await tx.queryOne<CircleRow>("SELECT * FROM circles WHERE id = $1", [
      input.circleId,
    ]);
    if (!circle) throw new DomainRuleError("Circle not found.", 404);
    if (circle.status !== "CONFIRMING" && circle.status !== "DELIVERED" && circle.status !== "ORDERED") {
      throw new DomainRuleError("Disputes can only be raised during active delivery or confirmation.");
    }

    const id = `disp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    await tx.execute(
      `INSERT INTO disputes (id, circle_id, basket_item_id, raised_by_user_id, reason, photo_data_url, status, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, 'open', $7)`,
      [
        id,
        input.circleId,
        input.basketItemId ?? null,
        input.userId,
        input.reason.trim(),
        input.photoDataUrl ?? null,
        new Date().toISOString(),
      ]
    );
    return id;
  });
}

export async function resolveDispute(
  db: DbAdapter,
  input: {
    disputeId: string;
    resolution: "resolved_refund" | "dismissed";
    resolutionNote: string;
  }
) {
  await db.transaction(async (tx) => {
    const disp = await tx.queryOne<{
      id: string;
      circle_id: string;
      basket_item_id: string | null;
      raised_by_user_id: string;
      status: string;
    }>("SELECT * FROM disputes WHERE id = $1", [input.disputeId]);
    if (!disp) throw new DomainRuleError("Dispute not found.", 404);
    if (disp.status !== "open") throw new DomainRuleError("Dispute already resolved.");

    await tx.execute("UPDATE disputes SET status = $1, resolution_note = $2 WHERE id = $3", [
      input.resolution,
      input.resolutionNote.trim(),
      disp.id,
    ]);

    if (input.resolution === "resolved_refund" && disp.basket_item_id) {
      const item = await tx.queryOne<BasketItemRow>("SELECT * FROM basket_items WHERE id = $1", [
        disp.basket_item_id,
      ]);
      if (item && item.status === "active") {
        const amt = Number(item.unit_price_paise) * Number(item.qty);
        await tx.execute(
          "UPDATE basket_items SET status = 'cancelled_pre', updated_at = $1 WHERE id = $2",
          [new Date().toISOString(), item.id]
        );
        await postLedgerEntriesTx(tx, {
          idempotencyKey: `dispute_refund:${disp.id}`,
          circleId: disp.circle_id,
          txType: "refund",
          note: `Dispute refund: ${input.resolutionNote}`,
          postings: buildUnlockPostings(disp.raised_by_user_id, amt),
        });
      }
    }
  });

  return { ok: true };
}

export async function postCircleMessage(
  db: DbAdapter,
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

  return db.transaction(async (tx) => {
    const member = await tx.queryOne<{ id: string }>(
      "SELECT id FROM circle_members WHERE circle_id = $1 AND user_id = $2 AND status = 'active'",
      [input.circleId, input.userId]
    );
    if (!member) throw new DomainRuleError("Join this circle to chat with neighbours.", 403);

    const id = `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const nowIso = new Date().toISOString();
    await tx.execute(
      "INSERT INTO circle_messages (id, circle_id, user_id, body, created_at) VALUES ($1, $2, $3, $4, $5)",
      [id, input.circleId, input.userId, trimmed, nowIso]
    );
    return { id, createdAt: nowIso };
  });
}

export async function runSweep(db: DbAdapter, nowMs: number = Date.now()): Promise<void> {
  const nowIso = new Date(nowMs).toISOString();

  await db.transaction(async (tx) => {
    const expiredOffers = await tx.query<TakeoverRow>(
      "SELECT * FROM takeover_offers WHERE status = 'open' AND expires_at <= $1",
      [nowIso]
    );

    for (const offer of expiredOffers) {
      const res = await tx.execute(
        "UPDATE takeover_offers SET status = 'expired' WHERE id = $1 AND status = 'open'",
        [offer.id]
      );
      if (res.changes !== 1) continue;

      const circle = (await tx.queryOne<{ host_id: string }>(
        "SELECT host_id FROM circles WHERE id = $1",
        [offer.circle_id]
      ))!;
      await tx.execute("UPDATE basket_items SET status = 'unclaimed_host', updated_at = $1 WHERE id = $2", [
        nowIso,
        offer.basket_item_id,
      ]);

      await postLedgerEntriesTx(tx, {
        idempotencyKey: `takeover_expired:${offer.id}`,
        circleId: offer.circle_id,
        txType: "host_reimbursement",
        note: "Unclaimed late-cancel item reimbursed to host",
        postings: buildUnclaimedHostReimbursementPostings(
          circle.host_id,
          offer.circle_id,
          Number(offer.real_cost_paise)
        ),
        enforceUserNonNegative: false,
      });
    }

    const expiredCircles = await tx.query<CircleRow>(
      "SELECT * FROM circles WHERE status = 'OPEN' AND closes_at <= $1",
      [nowIso]
    );

    for (const c of expiredCircles) {
      const total = await getCircleTotalPaise(tx, c.id);
      if (total >= Number(c.threshold_paise)) continue;

      assertCircleTransition("OPEN", "EXPIRED", {
        totalMembers: 1,
        checkedInMembers: 0,
        confirmedMembers: 0,
        openDisputesCount: 0,
        totalBasketPaise: total,
        thresholdPaise: Number(c.threshold_paise),
        nowMs,
        closesAtMs: new Date(c.closes_at).getTime(),
      });

      const items = await tx.query<{
        id: string;
        member_id: string;
        qty: number;
        unit_price_paise: number;
        name: string;
      }>(
        "SELECT id, member_id, qty, unit_price_paise, name FROM basket_items WHERE circle_id = $1 AND status = 'active'",
        [c.id]
      );

      for (const it of items) {
        const amt = Number(it.qty) * Number(it.unit_price_paise);
        await tx.execute("UPDATE basket_items SET status = 'cancelled_pre', updated_at = $1 WHERE id = $2", [
          nowIso,
          it.id,
        ]);
        await postLedgerEntriesTx(tx, {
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
        thresholdPaise: Number(c.threshold_paise),
        nowMs,
        closesAtMs: new Date(c.closes_at).getTime(),
      });

      await tx.execute("UPDATE circles SET status = 'REFUNDED' WHERE id = $1", [c.id]);
    }

    const confirmingCircles = await tx.query<CircleRow>(
      "SELECT * FROM circles WHERE status = 'CONFIRMING' AND auto_confirm_at IS NOT NULL AND auto_confirm_at <= $1",
      [nowIso]
    );

    for (const c of confirmingCircles) {
      const openDisp = await tx.queryOne<{ cnt: number | string }>(
        "SELECT COUNT(*) AS cnt FROM disputes WHERE circle_id = $1 AND status = 'open'",
        [c.id]
      );
      if (Number(openDisp?.cnt ?? 0) === 0) {
        await settleClosedCircleTx(tx, c, nowMs);
      }
    }
  });
}
