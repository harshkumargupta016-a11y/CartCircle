import type { DatabaseSync } from "node:sqlite";
import {
  assertBalancedEntries,
  buildTopupPostings,
  userAvailableAccount,
  userLockedAccount,
  type LedgerPosting,
  type LedgerTxType,
} from "@/domain/ledger";
import { runInTransaction } from "@/db/local-db";
import { paymentProvider } from "@/providers/payments";

export class InsufficientBalanceError extends Error {
  constructor(requiredPaise: number, availablePaise: number) {
    super(
      `Insufficient wallet balance. Required Rs ${(requiredPaise / 100).toFixed(0)}, available Rs ${(availablePaise / 100).toFixed(0)}.`
    );
    this.name = "InsufficientBalanceError";
  }
}

function parseAccountKey(accountKey: string): { userId: string | null; accountType: string } {
  if (accountKey.startsWith("user:")) {
    const [, userId, accountType] = accountKey.split(":");
    return { userId, accountType };
  }
  return { userId: null, accountType: accountKey };
}

export function ensureLedgerAccount(db: DatabaseSync, accountKey: string): string {
  const existing = db
    .prepare("SELECT id FROM ledger_accounts WHERE id = ?")
    .get(accountKey) as { id: string } | undefined;
  if (existing) return existing.id;

  const { userId, accountType } = parseAccountKey(accountKey);
  db.prepare(
    "INSERT INTO ledger_accounts (id, user_id, account_type, currency, created_at) VALUES (?, ?, ?, 'INR', ?)"
  ).run(accountKey, userId, accountType, new Date().toISOString());
  return accountKey;
}

export function getAccountBalance(db: DatabaseSync, accountKey: string): number {
  const row = db
    .prepare("SELECT COALESCE(SUM(amount_paise), 0) AS bal FROM ledger_entries WHERE account_id = ?")
    .get(accountKey) as { bal: number };
  return Number(row?.bal ?? 0);
}

/**
 * Posts an idempotent, double-entry balanced ledger transaction inside an existing SQLite transaction.
 */
export function postLedgerEntriesTx(
  db: DatabaseSync,
  params: {
    idempotencyKey: string;
    circleId?: string | null;
    txType: LedgerTxType;
    note: string;
    postings: LedgerPosting[];
    enforceUserNonNegative?: boolean;
  }
): { transactionId: string; deduplicated: boolean } {
  assertBalancedEntries(params.postings);

  const existing = db
    .prepare("SELECT id FROM ledger_transactions WHERE idempotency_key = ?")
    .get(params.idempotencyKey) as { id: string } | undefined;

  if (existing) {
    return { transactionId: existing.id, deduplicated: true };
  }

  // Ensure accounts & verify non-negative constraint for user available/locked debits
  for (const p of params.postings) {
    ensureLedgerAccount(db, p.accountKey);
    if (
      (params.enforceUserNonNegative ?? true) &&
      p.accountKey.startsWith("user:") &&
      p.amountPaise < 0
    ) {
      const current = getAccountBalance(db, p.accountKey);
      if (current + p.amountPaise < 0) {
        throw new InsufficientBalanceError(-p.amountPaise, current);
      }
    }
  }

  const nowIso = new Date().toISOString();
  const txId = `ltx_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  db.prepare(
    "INSERT INTO ledger_transactions (id, idempotency_key, circle_id, tx_type, note, created_at) VALUES (?, ?, ?, ?, ?, ?)"
  ).run(txId, params.idempotencyKey, params.circleId ?? null, params.txType, params.note, nowIso);

  const insertEntry = db.prepare(
    "INSERT INTO ledger_entries (id, transaction_id, account_id, amount_paise, created_at) VALUES (?, ?, ?, ?, ?)"
  );

  params.postings.forEach((p, index) => {
    insertEntry.run(`${txId}_${index}`, txId, p.accountKey, p.amountPaise, nowIso);
  });

  return { transactionId: txId, deduplicated: false };
}

export async function topupWalletSandbox(
  db: DatabaseSync,
  params: {
    userId: string;
    amountPaise: number;
    upiHandle: string;
    idempotencyKey: string;
  }
) {
  const intent = await paymentProvider.createUpiTopupIntent(params);
  const result = runInTransaction(db, () =>
    postLedgerEntriesTx(db, {
      idempotencyKey: params.idempotencyKey,
      txType: "topup",
      note: `Sandbox UPI top-up (${intent.upiHandle})`,
      postings: buildTopupPostings(params.userId, params.amountPaise),
      enforceUserNonNegative: false,
    })
  );

  return {
    ...result,
    intent,
    wallet: getUserWalletSummary(db, params.userId),
  };
}

export interface WalletLedgerRow {
  entryId: string;
  transactionId: string;
  idempotencyKey: string;
  txType: string;
  note: string;
  accountType: string;
  amountPaise: number;
  circleId: string | null;
  createdAt: string;
}

export function getUserWalletSummary(db: DatabaseSync, userId: string) {
  const availablePaise = getAccountBalance(db, userAvailableAccount(userId));
  const lockedPaise = getAccountBalance(db, userLockedAccount(userId));

  const rows = db
    .prepare(
      `SELECT
        le.id AS entryId,
        lt.id AS transactionId,
        lt.idempotency_key AS idempotencyKey,
        lt.tx_type AS txType,
        lt.note AS note,
        la.account_type AS accountType,
        le.amount_paise AS amountPaise,
        lt.circle_id AS circleId,
        lt.created_at AS createdAt
      FROM ledger_entries le
      JOIN ledger_transactions lt ON lt.id = le.transaction_id
      JOIN ledger_accounts la ON la.id = le.account_id
      WHERE la.user_id = ?
      ORDER BY lt.created_at DESC, le.id ASC
      LIMIT 100`
    )
    .all(userId) as unknown as WalletLedgerRow[];

  return {
    availablePaise,
    lockedPaise,
    ledger: rows,
  };
}

