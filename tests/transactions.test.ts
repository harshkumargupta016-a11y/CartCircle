import { beforeEach, describe, expect, it } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { initSchema, resetTestDb } from "@/db/local-db";
import {
  addItemToCircle,
  cancelBasketItem,
  checkInReady,
  claimTakeoverOffer,
  confirmHandoverMember,
  createCircle,
  getCircleDetail,
  placeOrderHost,
  raiseDispute,
  runSweep,
  uploadBillAndMarkReceived,
} from "@/server/services/circle-service";
import { getUserWalletSummary, topupWalletSandbox } from "@/server/services/wallet-service";

function setupUsers(db: DatabaseSync) {
  const now = new Date().toISOString();
  const stmt = db.prepare(
    "INSERT INTO users (id, phone_hash, first_name, locality, lat, lng, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)"
  );
  stmt.run("u1", "ph_1", "Priya", "Vijay Nagar", 22.7529, 75.8941, now);
  stmt.run("u2", "ph_2", "Aarav", "Vijay Nagar", 22.7534, 75.8932, now);
  stmt.run("u3", "ph_3", "Kabir", "Vijay Nagar", 22.7524, 75.8948, now);
}

describe("Transactional Ledger, Take-over Race & Circle State Machine", () => {
  let db: DatabaseSync;

  beforeEach(() => {
    db = new DatabaseSync(":memory:");
    initSchema(db);
    resetTestDb(db);
    setupUsers(db);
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

    const wallet = getUserWalletSummary(db, "u1");
    expect(wallet.availablePaise).toBe(20000);
    expect(wallet.ledger.length).toBe(1);
  });

  it("deducts ONLY real item cost on late cancel and handles concurrent takeover race safely", async () => {
    await topupWalletSandbox(db, { userId: "u1", amountPaise: 30000, upiHandle: "u1@upi", idempotencyKey: "t1" });
    await topupWalletSandbox(db, { userId: "u2", amountPaise: 30000, upiHandle: "u2@upi", idempotencyKey: "t2" });
    await topupWalletSandbox(db, { userId: "u3", amountPaise: 30000, upiHandle: "u3@upi", idempotencyKey: "t3" });

    const circle = createCircle(db, {
      hostUserId: "u1",
      title: "Evening Pool",
      locality: "Vijay Nagar",
      platform: "zepto",
      thresholdPaise: 14900,
      windowMinutes: 15,
    });

    // u1 adds Rs 60 butter + Rs 55 bread = Rs 115
    addItemToCircle(db, { circleId: circle.id, userId: "u1", catalogItemId: "amul-butter-100g", qty: 1, idempotencyKey: "a1" });
    addItemToCircle(db, { circleId: circle.id, userId: "u1", catalogItemId: "britannia-brown-bread", qty: 1, idempotencyKey: "a2" });
    // u2 adds Rs 54 eggs -> total Rs 169 (>= 149) -> READY_CHECK
    addItemToCircle(db, { circleId: circle.id, userId: "u2", catalogItemId: "eggoz-6pcs", qty: 1, idempotencyKey: "a3" });

    // Both check in (100% >= 80%)
    checkInReady(db, { circleId: circle.id, userId: "u1", method: "manual" });
    checkInReady(db, { circleId: circle.id, userId: "u2", method: "manual" });

    const ordered = placeOrderHost(db, { circleId: circle.id, hostUserId: "u1" });
    expect(ordered.status).toBe("ORDERED");

    // u2 cancels eggs AFTER order placed -> only Rs 54 real cost deducted from locked (available stays Rs 246!)
    const u2Eggs = ordered.items.find((i) => i.memberId === "u2")!;
    const afterCancel = cancelBasketItem(db, {
      circleId: circle.id,
      basketItemId: u2Eggs.id,
      userId: "u2",
      idempotencyKey: "late-cancel-u2",
    });

    const u2WalletAfterCancel = getUserWalletSummary(db, "u2");
    expect(u2WalletAfterCancel.availablePaise).toBe(24600); // Rs 300 - Rs 54 = Rs 246 (full wallet NOT taken)
    expect(u2WalletAfterCancel.lockedPaise).toBe(0);
    expect(afterCancel.takeovers).toHaveLength(1);
    expect(afterCancel.takeovers[0].status).toBe("open");

    const offerId = afterCancel.takeovers[0].id;

    // Two members (u3 and u1) race to claim the same offer
    const attempt1 = () => claimTakeoverOffer(db, { offerId, claimerUserId: "u3", idempotencyKey: "claim-u3" });
    const attempt2 = () => claimTakeoverOffer(db, { offerId, claimerUserId: "u1", idempotencyKey: "claim-u1" });

    expect(attempt1).not.toThrow();
    expect(attempt2).toThrow(/Already claimed|Another member already claimed/i);

    const afterClaim = getCircleDetail(db, circle.id, "u1");
    expect(afterClaim.takeovers[0].status).toBe("claimed");
    expect(afterClaim.takeovers[0].claimedByMemberId).toBe("u3");
  });

  it("auto-refunds everyone when timer expires below threshold (OPEN -> EXPIRED -> REFUNDED)", async () => {
    await topupWalletSandbox(db, { userId: "u1", amountPaise: 10000, upiHandle: "u1@upi", idempotencyKey: "et1" });
    const circle = createCircle(db, {
      hostUserId: "u1",
      title: "Missed Circle",
      locality: "Vijay Nagar",
      platform: "zepto",
      thresholdPaise: 14900,
      windowMinutes: 10,
    });
    addItemToCircle(db, { circleId: circle.id, userId: "u1", catalogItemId: "maggi-70g", qty: 1, idempotencyKey: "ea1" });
    expect(getUserWalletSummary(db, "u1").lockedPaise).toBe(1500);

    // Advance past closes_at
    runSweep(db, Date.now() + 20 * 60_000);

    const finalCircle = getCircleDetail(db, circle.id, "u1");
    expect(finalCircle.status).toBe("REFUNDED");
    const wallet = getUserWalletSummary(db, "u1");
    expect(wallet.lockedPaise).toBe(0);
    expect(wallet.availablePaise).toBe(10000);
  });

  it("releases funds and awards feature-flagged host credit when 80% confirm handover", async () => {
    await topupWalletSandbox(db, { userId: "u1", amountPaise: 20000, upiHandle: "u1@upi", idempotencyKey: "ht1" });
    await topupWalletSandbox(db, { userId: "u2", amountPaise: 20000, upiHandle: "u2@upi", idempotencyKey: "ht2" });

    const circle = createCircle(db, {
      hostUserId: "u1",
      title: "Handover Circle",
      locality: "Vijay Nagar",
      platform: "zepto",
      thresholdPaise: 14900,
      windowMinutes: 10,
    });

    addItemToCircle(db, { circleId: circle.id, userId: "u1", catalogItemId: "amul-butter-100g", qty: 2, idempotencyKey: "ha1" }); // Rs 120
    addItemToCircle(db, { circleId: circle.id, userId: "u2", catalogItemId: "britannia-brown-bread", qty: 1, idempotencyKey: "ha2" }); // Rs 55

    checkInReady(db, { circleId: circle.id, userId: "u1", method: "manual" });
    checkInReady(db, { circleId: circle.id, userId: "u2", method: "manual" });
    placeOrderHost(db, { circleId: circle.id, hostUserId: "u1" });

    await uploadBillAndMarkReceived(db, {
      circleId: circle.id,
      hostUserId: "u1",
      billImageDataUrl: "data:image/png;base64,MOCKBILL",
    });

    // Confirm both -> >=80% -> CLOSED
    confirmHandoverMember(db, { circleId: circle.id, userId: "u1" });
    const closed = confirmHandoverMember(db, { circleId: circle.id, userId: "u2" });
    expect(closed.status).toBe("CLOSED");

    const hostWallet = getUserWalletSummary(db, "u1");
    // Host started Rs 200, spent Rs 120, received Rs 120+55=175 from escrow + Rs 10 host reward = Rs 265
    expect(hostWallet.lockedPaise).toBe(0);
    expect(hostWallet.availablePaise).toBe(26500);
  });

  it("blocks auto-confirm release when an item-level dispute is open", async () => {
    await topupWalletSandbox(db, { userId: "u1", amountPaise: 20000, upiHandle: "u1@upi", idempotencyKey: "dt1" });
    await topupWalletSandbox(db, { userId: "u2", amountPaise: 20000, upiHandle: "u2@upi", idempotencyKey: "dt2" });

    const circle = createCircle(db, {
      hostUserId: "u1",
      title: "Dispute Circle",
      locality: "Vijay Nagar",
      platform: "zepto",
      thresholdPaise: 14900,
    });
    addItemToCircle(db, { circleId: circle.id, userId: "u1", catalogItemId: "amul-butter-100g", qty: 2, idempotencyKey: "da1" });
    addItemToCircle(db, { circleId: circle.id, userId: "u2", catalogItemId: "britannia-brown-bread", qty: 1, idempotencyKey: "da2" });
    checkInReady(db, { circleId: circle.id, userId: "u1", method: "manual" });
    checkInReady(db, { circleId: circle.id, userId: "u2", method: "manual" });
    placeOrderHost(db, { circleId: circle.id, hostUserId: "u1" });

    const afterDeliver = await uploadBillAndMarkReceived(db, {
      circleId: circle.id,
      hostUserId: "u1",
      billImageDataUrl: "data:image/png;base64,MOCK",
    });

    const u2Item = afterDeliver.items.find((i) => i.memberId === "u2")!;
    raiseDispute(db, {
      circleId: circle.id,
      basketItemId: u2Item.id,
      userId: "u2",
      reason: "Bread packet arrived torn",
    });

    // Advance past 2h auto-confirm timer
    runSweep(db, Date.now() + 3 * 3_600_000);
    const stillConfirming = getCircleDetail(db, circle.id, "u2");
    expect(stillConfirming.status).toBe("CONFIRMING");
  });
});

