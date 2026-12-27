import {
  assertBalancedEntries,
  buildTopupPostings,
  userAvailableAccount,
  userLockedAccount,
  type LedgerPosting,
  type LedgerTxType,
} from "../../shared/ledger";
import type { WalletLedgerRow } from "../../shared/types";
import type { DbAdapter, DbTx } from "../db";
import { paymentProvider } from "../providers/payments";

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

export async function ensureLedgerAccount(tx: DbTx, accountKey: string): Promise<string> {
  const existing = await tx.queryOne<{ id: string }>(
    "SELECT id FROM ledger_accounts WHERE id = $1",
    [accountKey]
  );
  if (existing) return existing.id;

  const { userId, accountType } = parseAccountKey(accountKey);
  await tx.execute(
    "INSERT INTO ledger_accounts (id, user_id, account_type, currency, created_at) VALUES ($1, $2, $3, 'INR', $4)",
    [accountKey, userId, accountType, new Date().toISOString()]
  );
  return accountKey;
}

export async function getAccountBalance(tx: DbTx, accountKey: string): Promise<number> {
  const row = await tx.queryOne<{ bal: number | string }>(
    "SELECT COALESCE(SUM(amount_paise), 0) AS bal FROM ledger_entries WHERE account_id = $1",
    [accountKey]
  );
  return Number(row?.bal ?? 0);
}

export async function postLedgerEntriesTx(
  tx: DbTx,
  params: {
    idempotencyKey: string;
    circleId?: string | null;
    txType: LedgerTxType;
    note: string;
    postings: LedgerPosting[];
    enforceUserNonNegative?: boolean;
  }
): Promise<{ transactionId: string; deduplicated: boolean }> {
  assertBalancedEntries(params.postings);

  const existing = await tx.queryOne<{ id: string }>(
    "SELECT id FROM ledger_transactions WHERE idempotency_key = $1",
    [params.idempotencyKey]
  );

  if (existing) {
    return { transactionId: existing.id, deduplicated: true };
  }

  for (const p of params.postings) {
    await ensureLedgerAccount(tx, p.accountKey);
    if (
      (params.enforceUserNonNegative ?? true) &&
      p.accountKey.startsWith("user:") &&
      p.amountPaise < 0
    ) {
      const current = await getAccountBalance(tx, p.accountKey);
      if (current + p.amountPaise < 0) {
        throw new InsufficientBalanceError(-p.amountPaise, current);
      }
    }
  }

  const nowIso = new Date().toISOString();
  const txId = `ltx_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  await tx.execute(
    "INSERT INTO ledger_transactions (id, idempotency_key, circle_id, tx_type, note, created_at) VALUES ($1, $2, $3, $4, $5, $6)",
    [txId, params.idempotencyKey, params.circleId ?? null, params.txType, params.note, nowIso]
  );

  for (let index = 0; index < params.postings.length; index++) {
    const p = params.postings[index];
    await tx.execute(
      "INSERT INTO ledger_entries (id, transaction_id, account_id, amount_paise, created_at) VALUES ($1, $2, $3, $4, $5)",
      [`${txId}_${index}`, txId, p.accountKey, p.amountPaise, nowIso]
    );
  }

  return { transactionId: txId, deduplicated: false };
}

export async function topupWalletSandbox(
  db: DbAdapter,
  params: {
    userId: string;
    amountPaise: number;
    upiHandle: string;
    idempotencyKey: string;
  }
) {
  const intent = await paymentProvider.createUpiTopupIntent(params);
  const result = await db.transaction(async (tx) =>
    postLedgerEntriesTx(tx, {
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
    wallet: await getUserWalletSummary(db, params.userId),
  };
}

export async function getUserWalletSummary(db: DbAdapter, userId: string) {
  const availablePaise = await getAccountBalance(db, userAvailableAccount(userId));
  const lockedPaise = await getAccountBalance(db, userLockedAccount(userId));

  const rows = await db.query<WalletLedgerRow>(
    `SELECT
      le.id AS "entryId",
      lt.id AS "transactionId",
      lt.idempotency_key AS "idempotencyKey",
      lt.tx_type AS "txType",
      lt.note AS note,
      la.account_type AS "accountType",
      le.amount_paise AS "amountPaise",
      lt.circle_id AS "circleId",
      lt.created_at AS "createdAt"
    FROM ledger_entries le
    JOIN ledger_transactions lt ON lt.id = le.transaction_id
    JOIN ledger_accounts la ON la.id = le.account_id
    WHERE la.user_id = $1
    ORDER BY lt.created_at DESC, le.id ASC
    LIMIT 100`,
    [userId]
  );

  return {
    availablePaise,
    lockedPaise,
    ledger: rows,
  };
}
