import { DatabaseSync } from "node:sqlite";
import path from "node:path";

export type DbInstance = DatabaseSync;

const globalForDb = globalThis as unknown as {
  __cartcircleDb?: DatabaseSync;
  __cartcircleDbPath?: string;
};

const SCHEMA_SQL = `
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  phone_hash TEXT NOT NULL UNIQUE,
  first_name TEXT NOT NULL,
  locality TEXT NOT NULL,
  lat REAL NOT NULL,
  lng REAL NOT NULL,
  trust_score INTEGER NOT NULL DEFAULT 90,
  strikes INTEGER NOT NULL DEFAULT 0,
  reliable_payer_badge INTEGER NOT NULL DEFAULT 1,
  on_time_pickup_badge INTEGER NOT NULL DEFAULT 1,
  women_safety_only INTEGER NOT NULL DEFAULT 0,
  dpdp_consented_at TEXT,
  deleted_at TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS circles (
  id TEXT PRIMARY KEY,
  host_id TEXT NOT NULL REFERENCES users(id),
  title TEXT NOT NULL,
  locality TEXT NOT NULL,
  platform TEXT NOT NULL,
  threshold_paise INTEGER NOT NULL,
  delivery_fee_paise INTEGER NOT NULL,
  small_cart_fee_paise INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'OPEN',
  radius_meters INTEGER NOT NULL,
  center_lat REAL NOT NULL,
  center_lng REAL NOT NULL,
  pickup_lat REAL NOT NULL,
  pickup_lng REAL NOT NULL,
  pickup_landmark TEXT NOT NULL,
  women_safety_only INTEGER NOT NULL DEFAULT 0,
  closes_at TEXT NOT NULL,
  ordered_at TEXT,
  delivered_at TEXT,
  auto_confirm_at TEXT,
  bill_image_url TEXT,
  bill_check_json TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS circle_members (
  id TEXT PRIMARY KEY,
  circle_id TEXT NOT NULL REFERENCES circles(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  role TEXT NOT NULL DEFAULT 'member',
  member_lat REAL NOT NULL,
  member_lng REAL NOT NULL,
  checked_in_at TEXT,
  check_in_method TEXT,
  confirmed_handover_at TEXT,
  status TEXT NOT NULL DEFAULT 'active',
  joined_at TEXT NOT NULL,
  UNIQUE(circle_id, user_id)
);

CREATE TABLE IF NOT EXISTS basket_items (
  id TEXT PRIMARY KEY,
  circle_id TEXT NOT NULL REFERENCES circles(id),
  member_id TEXT NOT NULL REFERENCES users(id),
  catalog_item_id TEXT NOT NULL,
  name TEXT NOT NULL,
  pack_size TEXT NOT NULL,
  qty INTEGER NOT NULL,
  unit_price_paise INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS takeover_offers (
  id TEXT PRIMARY KEY,
  basket_item_id TEXT NOT NULL UNIQUE REFERENCES basket_items(id),
  circle_id TEXT NOT NULL REFERENCES circles(id),
  original_member_id TEXT NOT NULL REFERENCES users(id),
  claimed_by_member_id TEXT REFERENCES users(id),
  real_cost_paise INTEGER NOT NULL,
  expires_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS ledger_accounts (
  id TEXT PRIMARY KEY,
  user_id TEXT REFERENCES users(id),
  account_type TEXT NOT NULL,
  currency TEXT NOT NULL DEFAULT 'INR',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS ledger_transactions (
  id TEXT PRIMARY KEY,
  idempotency_key TEXT NOT NULL UNIQUE,
  circle_id TEXT REFERENCES circles(id),
  tx_type TEXT NOT NULL,
  note TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS ledger_entries (
  id TEXT PRIMARY KEY,
  transaction_id TEXT NOT NULL REFERENCES ledger_transactions(id),
  account_id TEXT NOT NULL REFERENCES ledger_accounts(id),
  amount_paise INTEGER NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS disputes (
  id TEXT PRIMARY KEY,
  circle_id TEXT NOT NULL REFERENCES circles(id),
  basket_item_id TEXT REFERENCES basket_items(id),
  raised_by_user_id TEXT NOT NULL REFERENCES users(id),
  reason TEXT NOT NULL,
  photo_data_url TEXT,
  status TEXT NOT NULL DEFAULT 'open',
  resolution_note TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS circle_messages (
  id TEXT PRIMARY KEY,
  circle_id TEXT NOT NULL REFERENCES circles(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  body TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS safety_reports (
  id TEXT PRIMARY KEY,
  reporter_user_id TEXT NOT NULL REFERENCES users(id),
  target_user_id TEXT REFERENCES users(id),
  circle_id TEXT REFERENCES circles(id),
  kind TEXT NOT NULL,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS waitlist_leads (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  contact TEXT NOT NULL,
  locality TEXT NOT NULL,
  role_type TEXT NOT NULL,
  notes TEXT,
  created_at TEXT NOT NULL
);
`;

export function initSchema(db: DatabaseSync): void {
  db.exec(SCHEMA_SQL);
}

export function getDb(customPath?: string): DatabaseSync {
  const targetPath =
    customPath ??
    process.env.LOCAL_DB_PATH ??
    path.join(process.cwd(), ".cartcircle-local.db");

  if (globalForDb.__cartcircleDb && globalForDb.__cartcircleDbPath === targetPath) {
    return globalForDb.__cartcircleDb;
  }

  const db = new DatabaseSync(targetPath);
  initSchema(db);

  globalForDb.__cartcircleDb = db;
  globalForDb.__cartcircleDbPath = targetPath;
  return db;
}

export function resetTestDb(db: DatabaseSync): void {
  db.exec(`
    DROP TABLE IF EXISTS waitlist_leads;
    DROP TABLE IF EXISTS safety_reports;
    DROP TABLE IF EXISTS circle_messages;
    DROP TABLE IF EXISTS disputes;
    DROP TABLE IF EXISTS ledger_entries;
    DROP TABLE IF EXISTS ledger_transactions;
    DROP TABLE IF EXISTS ledger_accounts;
    DROP TABLE IF EXISTS takeover_offers;
    DROP TABLE IF EXISTS basket_items;
    DROP TABLE IF EXISTS circle_members;
    DROP TABLE IF EXISTS circles;
    DROP TABLE IF EXISTS users;
  `);
  initSchema(db);
}

/**
 * Runs an atomic IMMEDIATE transaction so concurrent lock, state transition,
 * and takeover claims are strictly serialized.
 */
export function runInTransaction<T>(db: DatabaseSync, fn: () => T): T {
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = fn();
    db.exec("COMMIT");
    return result;
  } catch (err) {
    try {
      db.exec("ROLLBACK");
    } catch {
      // Ignore rollback errors if connection already rolled back
    }
    throw err;
  }
}

