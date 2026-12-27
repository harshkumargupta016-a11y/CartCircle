import { beforeEach, describe, expect, it } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { createSqliteAdapter, initSchemaOnAdapter, type DbAdapter } from "@api/db";
import {
  addItemToCircle,
  cancelBasketItem,
  cancelCircleHost,
  checkInReady,
  claimTakeoverOffer,
  confirmHandoverMember,
  createCircle,
  getCircleDetail,
  lockCartHost,
  placeOrderHost,
  raiseDispute,
  retryFailedOrderEmails,
  runSweep,
  unlockCartHost,
  updatePickupLandmark,
  uploadBillAndMarkReceived,
} from "@api/services/circle-service";
import { getUserWalletSummary, topupWalletSandbox } from "@api/services/wallet-service";

async function setupUsers(db: DbAdapter) {
  const now = new Date().toISOString();
  await db.execute(
    "INSERT INTO users (id, email, phone_hash, first_name, locality, lat, lng, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)",
    ["u1", "priya@example.com", "ph_1", "Priya", "Vijay Nagar", 22.7529, 75.8941, now]
  );
  await db.execute(
    "INSERT INTO users (id, email, phone_hash, first_name, locality, lat, lng, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)",
    ["u2", "aarav@example.com", "ph_2", "Aarav", "Vijay Nagar", 22.7534, 75.8932, now]
  );
  await db.execute(
    "INSERT INTO users (id, email, phone_hash, first_name, locality, lat, lng, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)",
    ["u3", "kabir@example.com", "ph_3", "Kabir", "Vijay Nagar", 22.7524, 75.8948, now]
  );
}

describe("Transactional Ledger, Take-over Race & Circle State Machine", () => {
  let db: DbAdapter;

  beforeEach(async () => {
    const sqlite = new DatabaseSync(":memory:");
    sqlite.exec("PRAGMA foreign_keys = ON;");
    db = createSqliteAdapter(sqlite);
    await initSchemaOnAdapter(db);
    await setupUsers(db);
  });

  it("supports idempotent sandbox top-ups without double-crediting", async () => {
    await topupWalletSandbox(db, {
      userId: "u1",
      amountPaise: 20000,
      upiHandle: "priya@okaxis",
      idempotencyKey: "topup-key-1",
    });
    await topupWalletSandbox(db, {
      userId: "u1",
      amountPaise: 20000,
      upiHandle: "priya@okaxis",
      idempotencyKey: "topup-key-1",
    });

    const wallet = await getUserWalletSummary(db, "u1");
    expect(wallet.availablePaise).toBe(20000);
    expect(wallet.ledger.length).toBe(1);
  });

  it("deducts ONLY real item cost on late cancel and handles concurrent takeover race safely", async () => {
    await topupWalletSandbox(db, { userId: "u1", amountPaise: 30000, upiHandle: "u1@upi", idempotencyKey: "t1" });
    await topupWalletSandbox(db, { userId: "u2", amountPaise: 30000, upiHandle: "u2@upi", idempotencyKey: "t2" });
    await topupWalletSandbox(db, { userId: "u3", amountPaise: 30000, upiHandle: "u3@upi", idempotencyKey: "t3" });

    const circle = await createCircle(db, {
      hostUserId: "u1",
      title: "Evening Pool",
      locality: "Vijay Nagar",
      platform: "zepto",
      thresholdPaise: 14900,
      windowMinutes: 15,
    });

    await addItemToCircle(db, { circleId: circle.id, userId: "u1", catalogItemId: "amul-butter-100g", qty: 1, idempotencyKey: "a1" });
    await addItemToCircle(db, { circleId: circle.id, userId: "u1", catalogItemId: "britannia-brown-bread", qty: 1, idempotencyKey: "a2" });
    await addItemToCircle(db, { circleId: circle.id, userId: "u2", catalogItemId: "eggoz-6pcs", qty: 1, idempotencyKey: "a3" });

    await lockCartHost(db, { circleId: circle.id, hostUserId: "u1" });
    const ordered = await placeOrderHost(db, { circleId: circle.id, hostUserId: "u1" });
    expect(ordered.status).toBe("ORDERED");

    await checkInReady(db, { circleId: circle.id, userId: "u1", method: "manual" });
    await checkInReady(db, { circleId: circle.id, userId: "u2", method: "manual" });

    const u2Eggs = ordered.items.find((i) => i.memberId === "u2")!;
    const afterCancel = await cancelBasketItem(db, {
      circleId: circle.id,
      basketItemId: u2Eggs.id,
      userId: "u2",
      idempotencyKey: "late-cancel-u2",
    });

    const u2WalletAfterCancel = await getUserWalletSummary(db, "u2");
    expect(u2WalletAfterCancel.availablePaise).toBe(24600);
    expect(u2WalletAfterCancel.lockedPaise).toBe(0);
    expect(afterCancel.takeovers).toHaveLength(1);
    expect(afterCancel.takeovers[0].status).toBe("open");

    const offerId = afterCancel.takeovers[0].id;

    await expect(
      claimTakeoverOffer(db, { offerId, claimerUserId: "u3", idempotencyKey: "claim-u3" })
    ).resolves.toBeDefined();

    await expect(
      claimTakeoverOffer(db, { offerId, claimerUserId: "u1", idempotencyKey: "claim-u1" })
    ).rejects.toThrow(/Already claimed|Another member already claimed/i);

    const afterClaim = await getCircleDetail(db, circle.id, "u1");
    expect(afterClaim.takeovers[0].status).toBe("claimed");
    expect(afterClaim.takeovers[0].claimedByMemberId).toBe("u3");
  });

  it("auto-refunds everyone when timer expires below threshold (OPEN -> EXPIRED -> REFUNDED)", async () => {
    await topupWalletSandbox(db, { userId: "u1", amountPaise: 10000, upiHandle: "u1@upi", idempotencyKey: "et1" });
    const circle = await createCircle(db, {
      hostUserId: "u1",
      title: "Missed Circle",
      locality: "Vijay Nagar",
      platform: "zepto",
      thresholdPaise: 14900,
      windowMinutes: 10,
    });
    await addItemToCircle(db, { circleId: circle.id, userId: "u1", catalogItemId: "maggi-70g", qty: 1, idempotencyKey: "ea1" });
    expect((await getUserWalletSummary(db, "u1")).lockedPaise).toBe(1500);

    await runSweep(db, Date.now() + 20 * 60_000);

    const finalCircle = await getCircleDetail(db, circle.id, "u1");
    expect(finalCircle.status).toBe("REFUNDED");
    const wallet = await getUserWalletSummary(db, "u1");
    expect(wallet.lockedPaise).toBe(0);
    expect(wallet.availablePaise).toBe(10000);
  });

  it("releases funds and awards feature-flagged host credit when 80% confirm handover", async () => {
    await topupWalletSandbox(db, { userId: "u1", amountPaise: 20000, upiHandle: "u1@upi", idempotencyKey: "ht1" });
    await topupWalletSandbox(db, { userId: "u2", amountPaise: 20000, upiHandle: "u2@upi", idempotencyKey: "ht2" });

    const circle = await createCircle(db, {
      hostUserId: "u1",
      title: "Handover Circle",
      locality: "Vijay Nagar",
      platform: "zepto",
      thresholdPaise: 14900,
      windowMinutes: 10,
    });

    await addItemToCircle(db, { circleId: circle.id, userId: "u1", catalogItemId: "amul-butter-100g", qty: 2, idempotencyKey: "ha1" });
    await addItemToCircle(db, { circleId: circle.id, userId: "u2", catalogItemId: "britannia-brown-bread", qty: 1, idempotencyKey: "ha2" });

    await lockCartHost(db, { circleId: circle.id, hostUserId: "u1" });
    await placeOrderHost(db, { circleId: circle.id, hostUserId: "u1" });
    await checkInReady(db, { circleId: circle.id, userId: "u1", method: "manual" });
    await checkInReady(db, { circleId: circle.id, userId: "u2", method: "manual" });

    await uploadBillAndMarkReceived(db, {
      circleId: circle.id,
      hostUserId: "u1",
      billImageDataUrl: "data:image/png;base64,MOCKBILL",
    });

    await confirmHandoverMember(db, { circleId: circle.id, userId: "u1" });
    const closed = await confirmHandoverMember(db, { circleId: circle.id, userId: "u2" });
    expect(closed.status).toBe("CLOSED");

    const hostWallet = await getUserWalletSummary(db, "u1");
    expect(hostWallet.lockedPaise).toBe(0);
    expect(hostWallet.availablePaise).toBe(26500);
  });

  it("blocks auto-confirm release when an item-level dispute is open", async () => {
    await topupWalletSandbox(db, { userId: "u1", amountPaise: 20000, upiHandle: "u1@upi", idempotencyKey: "dt1" });
    await topupWalletSandbox(db, { userId: "u2", amountPaise: 20000, upiHandle: "u2@upi", idempotencyKey: "dt2" });

    const circle = await createCircle(db, {
      hostUserId: "u1",
      title: "Dispute Circle",
      locality: "Vijay Nagar",
      platform: "zepto",
      thresholdPaise: 14900,
    });
    await addItemToCircle(db, { circleId: circle.id, userId: "u1", catalogItemId: "amul-butter-100g", qty: 2, idempotencyKey: "da1" });
    await addItemToCircle(db, { circleId: circle.id, userId: "u2", catalogItemId: "britannia-brown-bread", qty: 1, idempotencyKey: "da2" });
    await lockCartHost(db, { circleId: circle.id, hostUserId: "u1" });
    await placeOrderHost(db, { circleId: circle.id, hostUserId: "u1" });

    const afterDeliver = await uploadBillAndMarkReceived(db, {
      circleId: circle.id,
      hostUserId: "u1",
      billImageDataUrl: "data:image/png;base64,MOCK",
    });

    const u2Item = afterDeliver.items.find((i) => i.memberId === "u2")!;
    await raiseDispute(db, {
      circleId: circle.id,
      basketItemId: u2Item.id,
      userId: "u2",
      reason: "Bread packet arrived torn",
    });

    await runSweep(db, Date.now() + 3 * 3_600_000);
    const stillConfirming = await getCircleDetail(db, circle.id, "u2");
    expect(stillConfirming.status).toBe("CONFIRMING");
  });

  it("blocks joining outside circle radius and hides exact location from non-members", async () => {
    const now = new Date().toISOString();
    await db.execute(
      "INSERT INTO users (id, email, phone_hash, first_name, locality, lat, lng, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)",
      ["u_far", "far@example.com", "ph_far", "FarUser", "Bhawarkuan", 22.6924, 75.8676, now]
    );
    await topupWalletSandbox(db, {
      userId: "u_far",
      amountPaise: 20000,
      upiHandle: "far@upi",
      idempotencyKey: "far-t1",
    });

    const circle = await createCircle(db, {
      hostUserId: "u1",
      title: "Tight Radius Circle",
      locality: "Vijay Nagar",
      platform: "blinkit",
      radiusMeters: 200,
      thresholdPaise: 14900,
    });

    const nonMemberView = await getCircleDetail(db, circle.id, "u_far");
    expect(nonMemberView.viewerIsMember).toBe(false);
    expect(nonMemberView.pickupAnalysis).toBeNull();
    expect(nonMemberView.pickupLandmark).toContain("Public spot");

    await expect(
      addItemToCircle(db, {
        circleId: circle.id,
        userId: "u_far",
        catalogItemId: "maggi-70g",
        qty: 1,
        idempotencyKey: "far-join-1",
      })
    ).rejects.toThrow(/radius/i);
  });

  it("lets only the host change the pickup landmark to a public landmark", async () => {
    const circle = await createCircle(db, {
      hostUserId: "u1",
      title: "Landmark Circle",
      locality: "Vijay Nagar",
      platform: "instamart",
      radiusMeters: 300,
      womenSafetyOnly: true,
    });

    await expect(
      updatePickupLandmark(db, {
        circleId: circle.id,
        hostUserId: "u2",
        landmarkId: "palasia-saket-gate",
      })
    ).rejects.toThrow(/Only the host/i);

    await expect(
      updatePickupLandmark(db, {
        circleId: circle.id,
        hostUserId: "u1",
        landmarkId: "vijay-nagar-sanchi",
      })
    ).rejects.toThrow(/Women-safety mode/i);

    const updated = await updatePickupLandmark(db, {
      circleId: circle.id,
      hostUserId: "u1",
      landmarkId: "palasia-saket-gate",
    });
    expect(updated.pickupLandmark).toContain("Saket Nagar Club Gate");
  });

  it("supports custom items with productUrl, drops READY back to OPEN on remove, and expires READY 30m after closing", async () => {
    await topupWalletSandbox(db, { userId: "u1", amountPaise: 30000, upiHandle: "u1@upi", idempotencyKey: "cu1" });
    const circle = await createCircle(db, {
      hostUserId: "u1",
      title: "Custom Item Circle",
      locality: "Vijay Nagar",
      platform: "zepto",
      thresholdPaise: 10000,
      windowMinutes: 10,
    });

    await expect(
      addItemToCircle(db, {
        circleId: circle.id,
        userId: "u1",
        name: "Craft Beer Six Pack",
        packSize: "6 x 330 ml",
        unitPricePaise: 9000,
        qty: 1,
        idempotencyKey: "restricted-custom-1",
      })
    ).rejects.toThrow(/Age-restricted/i);

    const ready = await addItemToCircle(db, {
      circleId: circle.id,
      userId: "u1",
      name: "Amul Gold Full Cream Milk",
      packSize: "1 L",
      unitPricePaise: 6800,
      qty: 2,
      productUrl: "https://www.zeptonow.com/pn/amul-gold",
      idempotencyKey: "custom-milk-1",
    });
    expect(ready.status).toBe("READY_CHECK");
    expect(ready.items[0].productUrl).toBe("https://www.zeptonow.com/pn/amul-gold");
    expect(ready.consolidatedChecklist[0].productUrl).toBe("https://www.zeptonow.com/pn/amul-gold");

    const backToOpen = await cancelBasketItem(db, {
      circleId: circle.id,
      basketItemId: ready.items[0].id,
      userId: "u1",
      idempotencyKey: "drop-back-open-1",
    });
    expect(backToOpen.status).toBe("OPEN");

    await addItemToCircle(db, {
      circleId: circle.id,
      userId: "u1",
      name: "Amul Gold Full Cream Milk",
      packSize: "1 L",
      unitPricePaise: 6800,
      qty: 2,
      idempotencyKey: "custom-milk-2",
    });

    // At 15 minutes after closing (less than 30 min grace), READY must NOT expire
    await runSweep(db, Date.now() + 25 * 60_000);
    expect((await getCircleDetail(db, circle.id, "u1")).status).toBe("READY_CHECK");

    // At 31 minutes after closing, READY expires and auto-refunds
    await runSweep(db, Date.now() + 41 * 60_000);
    expect((await getCircleDetail(db, circle.id, "u1")).status).toBe("REFUNDED");
    const wallet = await getUserWalletSummary(db, "u1");
    expect(wallet.lockedPaise).toBe(0);
    expect(wallet.availablePaise).toBe(30000);
  });

  it("supports lock -> unlock -> lock -> ordered exactly once with email log recording and host cancel refund", async () => {
    await topupWalletSandbox(db, { userId: "u1", amountPaise: 30000, upiHandle: "u1@upi", idempotencyKey: "lk1" });
    await topupWalletSandbox(db, { userId: "u2", amountPaise: 30000, upiHandle: "u2@upi", idempotencyKey: "lk2" });

    const circle = await createCircle(db, {
      hostUserId: "u1",
      title: "Lock Flow Circle",
      locality: "Vijay Nagar",
      platform: "zepto",
      thresholdPaise: 10000,
    });

    await addItemToCircle(db, {
      circleId: circle.id,
      userId: "u1",
      catalogItemId: "amul-butter-100g",
      qty: 1,
      idempotencyKey: "lk-a1",
    });
    await addItemToCircle(db, {
      circleId: circle.id,
      userId: "u2",
      catalogItemId: "britannia-brown-bread",
      qty: 1,
      idempotencyKey: "lk-a2",
    });

    const locked = await lockCartHost(db, { circleId: circle.id, hostUserId: "u1" });
    expect(locked.status).toBe("LOCKED");

    // Members cannot add items while LOCKED
    await expect(
      addItemToCircle(db, {
        circleId: circle.id,
        userId: "u2",
        catalogItemId: "maggi-70g",
        qty: 1,
        idempotencyKey: "lk-blocked",
      })
    ).rejects.toThrow(/LOCKED/i);

    // Host can unlock back to READY_CHECK
    const unlocked = await unlockCartHost(db, { circleId: circle.id, hostUserId: "u1" });
    expect(unlocked.status).toBe("READY_CHECK");

    // Re-lock and mark ORDERED exactly once
    await lockCartHost(db, { circleId: circle.id, hostUserId: "u1" });
    const ordered = await placeOrderHost(db, {
      circleId: circle.id,
      hostUserId: "u1",
      deliveryLocation: "Scheme 54 Gate No. 1",
    });
    expect(ordered.status).toBe("ORDERED");
    expect(ordered.deliveryLocation).toBe("Scheme 54 Gate No. 1");
    expect(ordered.orderEmailLogs?.length).toBe(2);

    // Second call to placeOrderHost fails
    await expect(
      placeOrderHost(db, { circleId: circle.id, hostUserId: "u1", deliveryLocation: "Again" })
    ).rejects.toThrow();

    // Retry failed emails works cleanly without crashing
    const retried = await retryFailedOrderEmails(db, { circleId: circle.id, hostUserId: "u1" });
    expect(retried.orderEmailLogs?.length).toBe(2);

    // Separate circle: host cancels before ordering and refunds members
    const c2 = await createCircle(db, {
      hostUserId: "u1",
      title: "Host Cancel Circle",
      locality: "Vijay Nagar",
      platform: "blinkit",
      thresholdPaise: 5000,
    });
    await addItemToCircle(db, {
      circleId: c2.id,
      userId: "u2",
      catalogItemId: "britannia-brown-bread",
      qty: 1,
      idempotencyKey: "hc-a1",
    });
    const cancelled = await cancelCircleHost(db, { circleId: c2.id, hostUserId: "u1" });
    expect(cancelled.status).toBe("REFUNDED");
  });

  it("enforces order-before-checkin flow: rejects order from READY_CHECK, allows order from LOCKED with 0 check-ins, rejects check-in while OPEN/READY_CHECK, allows check-in after ORDERED", async () => {
    await topupWalletSandbox(db, { userId: "u1", amountPaise: 30000, upiHandle: "u1@upi", idempotencyKey: "obc1" });
    await topupWalletSandbox(db, { userId: "u2", amountPaise: 30000, upiHandle: "u2@upi", idempotencyKey: "obc2" });

    const circle = await createCircle(db, {
      hostUserId: "u1",
      title: "Order Before Check-In",
      locality: "Vijay Nagar",
      platform: "zepto",
      thresholdPaise: 10000,
    });

    await addItemToCircle(db, {
      circleId: circle.id,
      userId: "u1",
      catalogItemId: "amul-butter-100g",
      qty: 1,
      idempotencyKey: "obc-a1",
    });

    // Check-in rejected while OPEN
    await expect(
      checkInReady(db, { circleId: circle.id, userId: "u1", method: "manual" })
    ).rejects.toThrow(/after the host locks/i);

    // Cross threshold -> READY_CHECK
    const ready = await addItemToCircle(db, {
      circleId: circle.id,
      userId: "u2",
      catalogItemId: "britannia-brown-bread",
      qty: 1,
      idempotencyKey: "obc-a2",
    });
    expect(ready.status).toBe("READY_CHECK");

    // Check-in still rejected while READY_CHECK
    await expect(
      checkInReady(db, { circleId: circle.id, userId: "u2", method: "manual" })
    ).rejects.toThrow(/after the host locks/i);

    // Order rejected directly from READY_CHECK
    await expect(
      placeOrderHost(db, { circleId: circle.id, hostUserId: "u1" })
    ).rejects.toThrow();

    // Lock cart -> ORDERED succeeds with zero check-ins
    const locked = await lockCartHost(db, { circleId: circle.id, hostUserId: "u1" });
    expect(locked.status).toBe("LOCKED");
    expect(locked.readyCheck.checkedInCount).toBe(0);

    const ordered = await placeOrderHost(db, {
      circleId: circle.id,
      hostUserId: "u1",
      deliveryLocation: "Scheme 54 Gate No. 1",
    });
    expect(ordered.status).toBe("ORDERED");
    expect(ordered.readyCheck.checkedInCount).toBe(0);

    // Member checks in AFTER ORDERED
    const afterCheckIn = await checkInReady(db, {
      circleId: circle.id,
      userId: "u2",
      method: "manual",
    });
    expect(afterCheckIn.readyCheck.checkedInCount).toBe(1);
  });
});
