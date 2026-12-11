export type LedgerAccountType =
  | "available"
  | "locked"
  | "escrow"
  | "external_upi"
  | "platform_fee"
  | "reward_pool";

export type LedgerTxType =
  | "topup"
  | "lock"
  | "unlock"
  | "late_cancel_deduct"
  | "late_cancel_split_credit"
  | "takeover_claim"
  | "host_reimbursement"
  | "host_settlement"
  | "refund"
  | "host_reward";

export interface LedgerPosting {
  accountKey: string; // e.g. `user:<id>:available`, `user:<id>:locked`, `system:escrow`
  amountPaise: number; // positive = credit, negative = debit
}

export class UnbalancedLedgerError extends Error {
  constructor(sumPaise: number) {
    super(`Double-entry invariant violated: postings sum to ${sumPaise} paise instead of 0.`);
    this.name = "UnbalancedLedgerError";
  }
}

export function userAvailableAccount(userId: string): string {
  return `user:${userId}:available`;
}

export function userLockedAccount(userId: string): string {
  return `user:${userId}:locked`;
}

export const SYSTEM_ACCOUNTS = {
  externalUpi: "system:external_upi",
  circleEscrow: (circleId: string) => `circle:${circleId}:escrow`,
  lateCancelPool: (circleId: string) => `circle:${circleId}:late_cancel_pool`,
  platformFee: "system:platform_fee",
  rewardPool: "system:reward_pool",
} as const;

export function assertBalancedEntries(postings: LedgerPosting[]): void {
  if (postings.length < 2) {
    throw new UnbalancedLedgerError(postings[0]?.amountPaise ?? 0);
  }
  const sum = postings.reduce((acc, p) => {
    if (!Number.isInteger(p.amountPaise)) {
      throw new Error(`Ledger amounts must be integer paise, got ${p.amountPaise}`);
    }
    return acc + p.amountPaise;
  }, 0);
  if (sum !== 0) {
    throw new UnbalancedLedgerError(sum);
  }
}

export function buildTopupPostings(userId: string, amountPaise: number): LedgerPosting[] {
  if (amountPaise <= 0) throw new Error("Top-up amount must be positive.");
  const postings: LedgerPosting[] = [
    { accountKey: SYSTEM_ACCOUNTS.externalUpi, amountPaise: -amountPaise },
    { accountKey: userAvailableAccount(userId), amountPaise },
  ];
  assertBalancedEntries(postings);
  return postings;
}

export function buildLockPostings(userId: string, amountPaise: number): LedgerPosting[] {
  if (amountPaise <= 0) throw new Error("Lock amount must be positive.");
  const postings: LedgerPosting[] = [
    { accountKey: userAvailableAccount(userId), amountPaise: -amountPaise },
    { accountKey: userLockedAccount(userId), amountPaise },
  ];
  assertBalancedEntries(postings);
  return postings;
}

export function buildUnlockPostings(userId: string, amountPaise: number): LedgerPosting[] {
  if (amountPaise <= 0) throw new Error("Unlock amount must be positive.");
  const postings: LedgerPosting[] = [
    { accountKey: userLockedAccount(userId), amountPaise: -amountPaise },
    { accountKey: userAvailableAccount(userId), amountPaise },
  ];
  assertBalancedEntries(postings);
  return postings;
}

/**
 * Post-order late cancel: deducts ONLY the real cost of that member's item
 * from their locked funds into the circle's late-cancel pool.
 */
export function buildLateCancelDeductionPostings(
  cancellingUserId: string,
  circleId: string,
  realCostPaise: number
): LedgerPosting[] {
  if (realCostPaise <= 0) throw new Error("Real cost must be positive.");
  const postings: LedgerPosting[] = [
    { accountKey: userLockedAccount(cancellingUserId), amountPaise: -realCostPaise },
    { accountKey: SYSTEM_ACCOUNTS.lateCancelPool(circleId), amountPaise: realCostPaise },
  ];
  assertBalancedEntries(postings);
  return postings;
}

/**
 * Splits a pool amount across contributor userIds (e.g. when a cancelled item is claimed or
 * when a host is reimbursed if unclaimed). Uses deterministic largest-remainder integer paise.
 */
export function splitPaiseEqually(totalPaise: number, recipientUserIds: string[]): Record<string, number> {
  if (recipientUserIds.length === 0) return {};
  const base = Math.floor(totalPaise / recipientUserIds.length);
  let remainder = totalPaise - base * recipientUserIds.length;
  const out: Record<string, number> = {};
  for (const uid of recipientUserIds) {
    const extra = remainder > 0 ? 1 : 0;
    if (remainder > 0) remainder -= 1;
    out[uid] = (out[uid] ?? 0) + base + extra;
  }
  return out;
}

export function buildTakeoverClaimPostings(
  claimerUserId: string,
  hostUserId: string,
  circleId: string,
  realCostPaise: number,
  otherContributorUserIds: string[]
): { claimPostings: LedgerPosting[]; splitPostings: LedgerPosting[] } {
  if (realCostPaise <= 0) throw new Error("Claim cost must be positive.");

  // Claimer pays realCostPaise from available -> host reimbursement/settlement
  const claimPostings: LedgerPosting[] = [
    { accountKey: userAvailableAccount(claimerUserId), amountPaise: -realCostPaise },
    { accountKey: userAvailableAccount(hostUserId), amountPaise: realCostPaise },
  ];
  assertBalancedEntries(claimPostings);

  // Original canceller's deducted realCostPaise in lateCancelPool is split among the other contributors
  const recipients = otherContributorUserIds.length > 0 ? otherContributorUserIds : [hostUserId];
  const splits = splitPaiseEqually(realCostPaise, recipients);
  const splitPostings: LedgerPosting[] = [
    { accountKey: SYSTEM_ACCOUNTS.lateCancelPool(circleId), amountPaise: -realCostPaise },
    ...Object.entries(splits).map(([uid, amt]) => ({
      accountKey: userAvailableAccount(uid),
      amountPaise: amt,
    })),
  ];
  assertBalancedEntries(splitPostings);

  return { claimPostings, splitPostings };
}

export function buildUnclaimedHostReimbursementPostings(
  hostUserId: string,
  circleId: string,
  realCostPaise: number
): LedgerPosting[] {
  if (realCostPaise <= 0) throw new Error("Reimbursement must be positive.");
  const postings: LedgerPosting[] = [
    { accountKey: SYSTEM_ACCOUNTS.lateCancelPool(circleId), amountPaise: -realCostPaise },
    { accountKey: userAvailableAccount(hostUserId), amountPaise: realCostPaise },
  ];
  assertBalancedEntries(postings);
  return postings;
}

export function buildHostSettlementPostings(
  hostUserId: string,
  memberCharges: Array<{ userId: string; lockedPaise: number; finalOwedPaise: number }>
): LedgerPosting[] {
  const postings: LedgerPosting[] = [];
  let totalToHost = 0;

  for (const m of memberCharges) {
    if (m.lockedPaise <= 0) continue;
    const owed = Math.min(m.lockedPaise, Math.max(0, m.finalOwedPaise));
    const refund = m.lockedPaise - owed;

    postings.push({ accountKey: userLockedAccount(m.userId), amountPaise: -m.lockedPaise });
    if (refund > 0) {
      postings.push({ accountKey: userAvailableAccount(m.userId), amountPaise: refund });
    }
    totalToHost += owed;
  }

  if (totalToHost > 0) {
    postings.push({ accountKey: userAvailableAccount(hostUserId), amountPaise: totalToHost });
  }

  if (postings.length === 0) return [];
  assertBalancedEntries(postings);
  return postings;
}

export function buildHostRewardPostings(hostUserId: string, rewardPaise: number): LedgerPosting[] {
  if (rewardPaise <= 0) return [];
  const postings: LedgerPosting[] = [
    { accountKey: SYSTEM_ACCOUNTS.rewardPool, amountPaise: -rewardPaise },
    { accountKey: userAvailableAccount(hostUserId), amountPaise: rewardPaise },
  ];
  assertBalancedEntries(postings);
  return postings;
}

