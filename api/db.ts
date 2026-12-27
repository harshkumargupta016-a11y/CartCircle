import { DatabaseSync } from "node:sqlite";
import path from "node:path";
import { Pool, type PoolClient } from "pg";
import {
  buildLateCancelDeductionPostings,
  buildLockPostings,
  buildTopupPostings,
  assertBalancedEntries,
  type LedgerPosting,
  type LedgerTxType,
} from "../shared/ledger";

export interface DbTx {
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>;
  queryOne<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T | null>;
  execute(sql: string, params?: unknown[]): Promise<{ changes: number }>;
}

export interface DbAdapter extends DbTx {
  readonly driver: "postgres" | "sqlite";
  transaction<T>(fn: (tx: DbTx) => Promise<T>): Promise<T>;
}

function toSqliteQuery(sql: string, params: unknown[] = []): { sql: string; params: unknown[] } {
  const ordered: unknown[] = [];
  const converted = sql.replace(/\$(\d+)/g, (_m, idxStr) => {
    const idx = Number(idxStr) - 1;
    ordered.push(params[idx]);
    return "?";
  });
  return { sql: converted, params: ordered.length > 0 ? ordered : params };
}

function createSqliteTx(db: DatabaseSync): DbTx {
  return {
    async query<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
      const q = toSqliteQuery(sql, params);
      return db.prepare(q.sql).all(...(q.params as never[])) as unknown as T[];
    },
    async queryOne<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T | null> {
      const q = toSqliteQuery(sql, params);
      const row = db.prepare(q.sql).get(...(q.params as never[])) as unknown as T | undefined;
      return row ?? null;
    },
    async execute(sql: string, params: unknown[] = []): Promise<{ changes: number }> {
      const q = toSqliteQuery(sql, params);
      const res = db.prepare(q.sql).run(...(q.params as never[]));
      return { changes: Number(res.changes ?? 0) };
    },
  };
}

export function createSqliteAdapter(db: DatabaseSync): DbAdapter {
  const base = createSqliteTx(db);
  return {
    driver: "sqlite",
    ...base,
    async transaction<T>(fn: (tx: DbTx) => Promise<T>): Promise<T> {
      db.exec("BEGIN IMMEDIATE");
      try {
        const result = await fn(base);
        db.exec("COMMIT");
        return result;
      } catch (err) {
        try {
          db.exec("ROLLBACK");
        } catch {
          // Ignore rollback error
        }
        throw err;
      }
    },
  };
}

function createPgTx(client: PoolClient): DbTx {
  return {
    async query<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
      const res = await client.query(sql, params);
      return res.rows as T[];
    },
    async queryOne<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T | null> {
      const res = await client.query(sql, params);
      return (res.rows[0] as T | undefined) ?? null;
    },
    async execute(sql: string, params: unknown[] = []): Promise<{ changes: number }> {
      const res = await client.query(sql, params);
      return { changes: Number(res.rowCount ?? 0) };
    },
  };
}

function createPgAdapter(pool: Pool): DbAdapter {
  return {
    driver: "postgres",
    async query<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
      const res = await pool.query(sql, params);
      return res.rows as T[];
    },
    async queryOne<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T | null> {
      const res = await pool.query(sql, params);
      return (res.rows[0] as T | undefined) ?? null;
    },
    async execute(sql: string, params: unknown[] = []): Promise<{ changes: number }> {
      const res = await pool.query(sql, params);
      return { changes: Number(res.rowCount ?? 0) };
    },
    async transaction<T>(fn: (tx: DbTx) => Promise<T>): Promise<T> {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const result = await fn(createPgTx(client));
        await client.query("COMMIT");
        return result;
      } catch (err) {
        try {
          await client.query("ROLLBACK");
        } catch {
          // Ignore rollback error
        }
        throw err;
      } finally {
        client.release();
      }
    },
  };
}

const PG_SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    email TEXT UNIQUE,
    phone_hash TEXT NOT NULL UNIQUE,
    first_name TEXT NOT NULL,
    locality TEXT NOT NULL,
    lat DOUBLE PRECISION NOT NULL,
    lng DOUBLE PRECISION NOT NULL,
    trust_score INTEGER NOT NULL DEFAULT 90,
    strikes INTEGER NOT NULL DEFAULT 0,
    reliable_payer_badge INTEGER NOT NULL DEFAULT 1,
    on_time_pickup_badge INTEGER NOT NULL DEFAULT 1,
    women_safety_only INTEGER NOT NULL DEFAULT 0,
    dpdp_consented_at TEXT,
    deleted_at TEXT,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS email_otps (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL,
    otp_hash TEXT NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0,
    expires_at TEXT NOT NULL,
    consumed_at TEXT,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS circles (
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
    center_lat DOUBLE PRECISION NOT NULL,
    center_lng DOUBLE PRECISION NOT NULL,
    pickup_lat DOUBLE PRECISION NOT NULL,
    pickup_lng DOUBLE PRECISION NOT NULL,
    pickup_landmark TEXT NOT NULL,
    women_safety_only INTEGER NOT NULL DEFAULT 0,
    closes_at TEXT NOT NULL,
    ordered_at TEXT,
    delivery_location TEXT,
    delivered_at TEXT,
    auto_confirm_at TEXT,
    bill_image_url TEXT,
    bill_check_json TEXT,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS circle_members (
    id TEXT PRIMARY KEY,
    circle_id TEXT NOT NULL REFERENCES circles(id),
    user_id TEXT NOT NULL REFERENCES users(id),
    role TEXT NOT NULL DEFAULT 'member',
    member_lat DOUBLE PRECISION NOT NULL,
    member_lng DOUBLE PRECISION NOT NULL,
    checked_in_at TEXT,
    check_in_method TEXT,
    confirmed_handover_at TEXT,
    status TEXT NOT NULL DEFAULT 'active',
    joined_at TEXT NOT NULL,
    UNIQUE(circle_id, user_id)
  )`,
  `CREATE TABLE IF NOT EXISTS basket_items (
    id TEXT PRIMARY KEY,
    circle_id TEXT NOT NULL REFERENCES circles(id),
    member_id TEXT NOT NULL REFERENCES users(id),
    catalog_item_id TEXT NOT NULL,
    name TEXT NOT NULL,
    pack_size TEXT NOT NULL,
    qty INTEGER NOT NULL,
    unit_price_paise INTEGER NOT NULL,
    product_url TEXT,
    status TEXT NOT NULL DEFAULT 'active',
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS takeover_offers (
    id TEXT PRIMARY KEY,
    basket_item_id TEXT NOT NULL UNIQUE REFERENCES basket_items(id),
    circle_id TEXT NOT NULL REFERENCES circles(id),
    original_member_id TEXT NOT NULL REFERENCES users(id),
    claimed_by_member_id TEXT REFERENCES users(id),
    real_cost_paise INTEGER NOT NULL,
    expires_at TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'open',
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS ledger_accounts (
    id TEXT PRIMARY KEY,
    user_id TEXT REFERENCES users(id),
    account_type TEXT NOT NULL,
    currency TEXT NOT NULL DEFAULT 'INR',
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS ledger_transactions (
    id TEXT PRIMARY KEY,
    idempotency_key TEXT NOT NULL UNIQUE,
    circle_id TEXT REFERENCES circles(id),
    tx_type TEXT NOT NULL,
    note TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS ledger_entries (
    id TEXT PRIMARY KEY,
    transaction_id TEXT NOT NULL REFERENCES ledger_transactions(id),
    account_id TEXT NOT NULL REFERENCES ledger_accounts(id),
    amount_paise INTEGER NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS disputes (
    id TEXT PRIMARY KEY,
    circle_id TEXT NOT NULL REFERENCES circles(id),
    basket_item_id TEXT REFERENCES basket_items(id),
    raised_by_user_id TEXT NOT NULL REFERENCES users(id),
    reason TEXT NOT NULL,
    photo_data_url TEXT,
    status TEXT NOT NULL DEFAULT 'open',
    resolution_note TEXT,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS circle_messages (
    id TEXT PRIMARY KEY,
    circle_id TEXT NOT NULL REFERENCES circles(id),
    user_id TEXT NOT NULL REFERENCES users(id),
    body TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS safety_reports (
    id TEXT PRIMARY KEY,
    reporter_user_id TEXT NOT NULL REFERENCES users(id),
    target_user_id TEXT REFERENCES users(id),
    circle_id TEXT REFERENCES circles(id),
    kind TEXT NOT NULL,
    reason TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'open',
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS waitlist_leads (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    contact TEXT NOT NULL,
    locality TEXT NOT NULL,
    role_type TEXT NOT NULL,
    notes TEXT,
    status TEXT NOT NULL DEFAULT 'pending',
    confirm_token TEXT,
    confirmed_at TEXT,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS order_email_logs (
    id TEXT PRIMARY KEY,
    circle_id TEXT NOT NULL REFERENCES circles(id),
    user_id TEXT NOT NULL REFERENCES users(id),
    email TEXT NOT NULL,
    status TEXT NOT NULL,
    error_message TEXT,
    attempts INTEGER NOT NULL DEFAULT 1,
    last_attempt_at TEXT NOT NULL,
    sent_at TEXT,
    UNIQUE(circle_id, user_id)
  )`,
];

export async function initSchemaOnAdapter(adapter: DbAdapter): Promise<void> {
  for (const stmt of PG_SCHEMA_STATEMENTS) {
    await adapter.execute(stmt);
  }
  try {
    await adapter.execute("ALTER TABLE basket_items ADD COLUMN product_url TEXT");
  } catch {
    // Column already exists
  }
  try {
    await adapter.execute("ALTER TABLE circles ADD COLUMN delivery_location TEXT");
  } catch {
    // Column already exists
  }
  try {
    await adapter.execute("ALTER TABLE waitlist_leads ADD COLUMN status TEXT NOT NULL DEFAULT 'pending'");
  } catch {
    // Column already exists
  }
  try {
    await adapter.execute("ALTER TABLE waitlist_leads ADD COLUMN confirm_token TEXT");
  } catch {
    // Column already exists
  }
  try {
    await adapter.execute("ALTER TABLE waitlist_leads ADD COLUMN confirmed_at TEXT");
  } catch {
    // Column already exists
  }
  // Safe column migration for pre-existing local SQLite databases without email column
  if (adapter.driver === "sqlite") {
    const cols = await adapter.query<{ name: string }>("PRAGMA table_info(users)");
    if (!cols.some((c) => c.name === "email")) {
      await adapter.execute("ALTER TABLE users ADD COLUMN email TEXT");
    }
  }
}

async function seedLedgerTx(
  tx: DbTx,
  params: {
    idempotencyKey: string;
    circleId?: string | null;
    txType: LedgerTxType;
    note: string;
    postings: LedgerPosting[];
  }
): Promise<void> {
  assertBalancedEntries(params.postings);
  const existing = await tx.queryOne<{ id: string }>(
    "SELECT id FROM ledger_transactions WHERE idempotency_key = $1",
    [params.idempotencyKey]
  );
  if (existing) return;

  const nowIso = new Date().toISOString();
  for (const p of params.postings) {
    const acc = await tx.queryOne<{ id: string }>("SELECT id FROM ledger_accounts WHERE id = $1", [
      p.accountKey,
    ]);
    if (!acc) {
      const userId = p.accountKey.startsWith("user:") ? p.accountKey.split(":")[1] : null;
      const accType = p.accountKey.startsWith("user:") ? p.accountKey.split(":")[2] : p.accountKey;
      await tx.execute(
        "INSERT INTO ledger_accounts (id, user_id, account_type, currency, created_at) VALUES ($1, $2, $3, 'INR', $4)",
        [p.accountKey, userId, accType, nowIso]
      );
    }
  }

  const txId = `ltx_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  await tx.execute(
    "INSERT INTO ledger_transactions (id, idempotency_key, circle_id, tx_type, note, created_at) VALUES ($1, $2, $3, $4, $5, $6)",
    [txId, params.idempotencyKey, params.circleId ?? null, params.txType, params.note, nowIso]
  );

  for (let i = 0; i < params.postings.length; i++) {
    const p = params.postings[i];
    await tx.execute(
      "INSERT INTO ledger_entries (id, transaction_id, account_id, amount_paise, created_at) VALUES ($1, $2, $3, $4, $5)",
      [`${txId}_${i}`, txId, p.accountKey, p.amountPaise, nowIso]
    );
  }
}

export async function ensureSeeded(adapter: DbAdapter): Promise<void> {
  const countRow = await adapter.queryOne<{ cnt: number | string }>("SELECT COUNT(*) AS cnt FROM users");
  if (Number(countRow?.cnt ?? 0) > 0) return;

  const now = new Date();
  const iso = (offsetMin: number) => new Date(now.getTime() + offsetMin * 60_000).toISOString();

  await adapter.transaction(async (tx) => {
    const recheck = await tx.queryOne<{ cnt: number | string }>("SELECT COUNT(*) AS cnt FROM users");
    if (Number(recheck?.cnt ?? 0) > 0) return;

    const seedUsers = [
      {
        id: "user_aarav",
        email: "aarav@cartcircle.in",
        phoneHash: "ph_aarav_98260",
        firstName: "Aarav",
        locality: "Vijay Nagar",
        lat: 22.7534,
        lng: 75.8932,
        trustScore: 96,
        strikes: 0,
        womenSafetyOnly: 0,
        topupPaise: 45000,
      },
      {
        id: "user_priya",
        email: "priya@cartcircle.in",
        phoneHash: "ph_priya_98261",
        firstName: "Priya",
        locality: "Vijay Nagar",
        lat: 22.7529,
        lng: 75.8941,
        trustScore: 98,
        strikes: 0,
        womenSafetyOnly: 1,
        topupPaise: 40000,
      },
      {
        id: "user_kabir",
        email: "kabir@cartcircle.in",
        phoneHash: "ph_kabir_98262",
        firstName: "Kabir",
        locality: "Vijay Nagar",
        lat: 22.7524,
        lng: 75.8948,
        trustScore: 89,
        strikes: 1,
        womenSafetyOnly: 0,
        topupPaise: 36000,
      },
      {
        id: "user_rohan",
        email: "rohan@cartcircle.in",
        phoneHash: "ph_rohan_98263",
        firstName: "Rohan",
        locality: "DAVV Campus",
        lat: 22.6887,
        lng: 75.8755,
        trustScore: 92,
        strikes: 0,
        womenSafetyOnly: 0,
        topupPaise: 32000,
      },
      {
        id: "user_neha",
        email: "neha@cartcircle.in",
        phoneHash: "ph_neha_98264",
        firstName: "Neha",
        locality: "DAVV Campus",
        lat: 22.6894,
        lng: 75.8762,
        trustScore: 95,
        strikes: 0,
        womenSafetyOnly: 1,
        topupPaise: 35000,
      },
      {
        id: "user_ananya",
        email: "ananya@cartcircle.in",
        phoneHash: "ph_ananya_98265",
        firstName: "Ananya",
        locality: "Palasia",
        lat: 22.7247,
        lng: 75.8876,
        trustScore: 97,
        strikes: 0,
        womenSafetyOnly: 1,
        topupPaise: 42000,
      },
    ];

    for (const u of seedUsers) {
      await tx.execute(
        `INSERT INTO users (
          id, email, phone_hash, first_name, locality, lat, lng, trust_score, strikes,
          reliable_payer_badge, on_time_pickup_badge, women_safety_only, dpdp_consented_at, created_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 1, 1, $10, $11, $12)`,
        [
          u.id,
          u.email,
          u.phoneHash,
          u.firstName,
          u.locality,
          u.lat,
          u.lng,
          u.trustScore,
          u.strikes,
          u.womenSafetyOnly,
          iso(-1200),
          iso(-1200),
        ]
      );
      await seedLedgerTx(tx, {
        idempotencyKey: `seed_topup_${u.id}`,
        txType: "topup",
        note: "Initial Sandbox UPI wallet balance",
        postings: buildTopupPostings(u.id, u.topupPaise),
      });
    }

    // 1. Vijay Nagar Scheme 54 circle (OPEN: Rs 98 / Rs 149)
    await tx.execute(
      `INSERT INTO circles (
        id, host_id, title, locality, platform, threshold_paise, delivery_fee_paise, small_cart_fee_paise,
        status, radius_meters, center_lat, center_lng, pickup_lat, pickup_lng, pickup_landmark,
        women_safety_only, closes_at, created_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18)`,
      [
        "cir_vijay_zepto",
        "user_priya",
        "Scheme 54 Evening Milk & Maggi",
        "Vijay Nagar",
        "zepto",
        14900,
        3000,
        2000,
        "OPEN",
        300,
        22.753,
        75.8939,
        22.7532,
        75.8937,
        "Scheme 54 Gate No. 1 (Near Apollo DB City)",
        0,
        iso(18),
        iso(-4),
      ]
    );
    await tx.execute(
      "INSERT INTO circle_members (id, circle_id, user_id, role, member_lat, member_lng, checked_in_at, check_in_method, joined_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)",
      ["cm_vz_priya", "cir_vijay_zepto", "user_priya", "host", 22.7529, 75.8941, iso(-2), "gps", iso(-4)]
    );
    await tx.execute(
      "INSERT INTO circle_members (id, circle_id, user_id, role, member_lat, member_lng, checked_in_at, check_in_method, joined_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)",
      ["cm_vz_kabir", "cir_vijay_zepto", "user_kabir", "member", 22.7524, 75.8948, null, null, iso(-3)]
    );

    const vzItems = [
      { id: "bi_vz_1", memberId: "user_priya", catId: "amul-taaza-500ml", name: "Amul Taaza Toned Milk", pack: "500 ml", qty: 1, price: 2800 },
      { id: "bi_vz_2", memberId: "user_priya", catId: "britannia-brown-bread", name: "Britannia 100% Whole Wheat Bread", pack: "400 g", qty: 1, price: 5500 },
      { id: "bi_vz_3", memberId: "user_kabir", catId: "maggi-70g", name: "Maggi 2-Minute Masala Noodles", pack: "70 g", qty: 1, price: 1500 },
    ];
    for (const it of vzItems) {
      await tx.execute(
        "INSERT INTO basket_items (id, circle_id, member_id, catalog_item_id, name, pack_size, qty, unit_price_paise, status, updated_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'active', $9)",
        [it.id, "cir_vijay_zepto", it.memberId, it.catId, it.name, it.pack, it.qty, it.price, iso(-2)]
      );
      await seedLedgerTx(tx, {
        idempotencyKey: `seed_lock_${it.id}`,
        circleId: "cir_vijay_zepto",
        txType: "lock",
        note: `Locked for ${it.qty}x ${it.name}`,
        postings: buildLockPostings(it.memberId, it.qty * it.price),
      });
    }

    await tx.execute(
      "INSERT INTO circle_messages (id, circle_id, user_id, body, created_at) VALUES ($1, $2, $3, $4, $5)",
      ["msg_vz_1", "cir_vijay_zepto", "user_priya", "Ordering around 8:15 PM, Gate 1 par milte hain!", iso(-2)]
    );
    await tx.execute(
      "INSERT INTO circle_messages (id, circle_id, user_id, body, created_at) VALUES ($1, $2, $3, $4, $5)",
      ["msg_vz_2", "cir_vijay_zepto", "user_kabir", "Added 1 Maggi, Rs 51 more needed for free delivery.", iso(-1)]
    );

    // 2. DAVV Hostel circle (READY_CHECK)
    await tx.execute(
      `INSERT INTO circles (
        id, host_id, title, locality, platform, threshold_paise, delivery_fee_paise, small_cart_fee_paise,
        status, radius_meters, center_lat, center_lng, pickup_lat, pickup_lng, pickup_landmark,
        women_safety_only, closes_at, created_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18)`,
      [
        "cir_davv_blinkit",
        "user_rohan",
        "DAVV Takshashila Study-Night Snacks",
        "DAVV Campus",
        "blinkit",
        19900,
        3000,
        2000,
        "READY_CHECK",
        350,
        22.689,
        75.8758,
        22.6889,
        75.8758,
        "DAVV Takshashila Hostel Main Gate",
        1,
        iso(14),
        iso(-6),
      ]
    );
    await tx.execute(
      "INSERT INTO circle_members (id, circle_id, user_id, role, member_lat, member_lng, checked_in_at, check_in_method, joined_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)",
      ["cm_db_rohan", "cir_davv_blinkit", "user_rohan", "host", 22.6887, 75.8755, iso(-2), "gps", iso(-6)]
    );
    await tx.execute(
      "INSERT INTO circle_members (id, circle_id, user_id, role, member_lat, member_lng, checked_in_at, check_in_method, joined_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)",
      ["cm_db_neha", "cir_davv_blinkit", "user_neha", "member", 22.6894, 75.8762, iso(-1), "manual", iso(-5)]
    );

    const dbItems = [
      { id: "bi_db_1", memberId: "user_rohan", catId: "tata-tea-gold-100g", name: "Tata Tea Gold", pack: "100 g", qty: 1, price: 6800 },
      { id: "bi_db_2", memberId: "user_rohan", catId: "amul-butter-100g", name: "Amul Pasteurised Butter", pack: "100 g", qty: 1, price: 6000 },
      { id: "bi_db_3", memberId: "user_neha", catId: "bru-sachet-pack", name: "Bru Instant Coffee Sachet Pack", pack: "24 g", qty: 1, price: 4500 },
      { id: "bi_db_4", memberId: "user_neha", catId: "maggi-70g", name: "Maggi 2-Minute Masala Noodles", pack: "70 g", qty: 2, price: 1500 },
    ];
    for (const it of dbItems) {
      await tx.execute(
        "INSERT INTO basket_items (id, circle_id, member_id, catalog_item_id, name, pack_size, qty, unit_price_paise, status, updated_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'active', $9)",
        [it.id, "cir_davv_blinkit", it.memberId, it.catId, it.name, it.pack, it.qty, it.price, iso(-4)]
      );
      await seedLedgerTx(tx, {
        idempotencyKey: `seed_lock_${it.id}`,
        circleId: "cir_davv_blinkit",
        txType: "lock",
        note: `Locked for ${it.qty}x ${it.name}`,
        postings: buildLockPostings(it.memberId, it.qty * it.price),
      });
    }

    // 3. Palasia Saket Nagar circle (ORDERED with Up for Grabs)
    await tx.execute(
      `INSERT INTO circles (
        id, host_id, title, locality, platform, threshold_paise, delivery_fee_paise, small_cart_fee_paise,
        status, radius_meters, center_lat, center_lng, pickup_lat, pickup_lng, pickup_landmark,
        women_safety_only, closes_at, ordered_at, created_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19)`,
      [
        "cir_palasia_instamart",
        "user_ananya",
        "Saket Nagar Morning Curd & Eggs",
        "Palasia",
        "instamart",
        14900,
        3500,
        1500,
        "ORDERED",
        400,
        22.7247,
        75.8876,
        22.7248,
        75.8879,
        "Saket Nagar Club Gate (Old Palasia)",
        0,
        iso(5),
        iso(-3),
        iso(-12),
      ]
    );
    await tx.execute(
      "INSERT INTO circle_members (id, circle_id, user_id, role, member_lat, member_lng, checked_in_at, check_in_method, joined_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)",
      ["cm_pi_ananya", "cir_palasia_instamart", "user_ananya", "host", 22.7247, 75.8876, iso(-4), "gps", iso(-12)]
    );
    await tx.execute(
      "INSERT INTO circle_members (id, circle_id, user_id, role, member_lat, member_lng, checked_in_at, check_in_method, joined_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)",
      ["cm_pi_priya", "cir_palasia_instamart", "user_priya", "member", 22.7245, 75.8871, iso(-4), "gps", iso(-10)]
    );
    await tx.execute(
      "INSERT INTO circle_members (id, circle_id, user_id, role, member_lat, member_lng, checked_in_at, check_in_method, joined_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)",
      ["cm_pi_kabir", "cir_palasia_instamart", "user_kabir", "member", 22.7251, 75.8882, iso(-4), "manual", iso(-9)]
    );

    const piItems = [
      { id: "bi_pi_1", memberId: "user_ananya", catId: "curd-sachi-400g", name: "Sanchi Fresh Dahi Cup", pack: "400 g", qty: 1, price: 3800, status: "active" },
      { id: "bi_pi_2", memberId: "user_ananya", catId: "bananas-6pcs", name: "Robusta Bananas", pack: "6 pcs", qty: 1, price: 3600, status: "active" },
      { id: "bi_pi_3", memberId: "user_priya", catId: "amul-taaza-500ml", name: "Amul Taaza Toned Milk", pack: "500 ml", qty: 1, price: 2800, status: "active" },
      { id: "bi_pi_4", memberId: "user_kabir", catId: "eggoz-6pcs", name: "Eggoz Nutrition White Eggs", pack: "6 pcs", qty: 1, price: 5400, status: "up_for_grabs" },
    ];
    for (const it of piItems) {
      await tx.execute(
        "INSERT INTO basket_items (id, circle_id, member_id, catalog_item_id, name, pack_size, qty, unit_price_paise, status, updated_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)",
        [it.id, "cir_palasia_instamart", it.memberId, it.catId, it.name, it.pack, it.qty, it.price, it.status, iso(-2)]
      );
      await seedLedgerTx(tx, {
        idempotencyKey: `seed_lock_${it.id}`,
        circleId: "cir_palasia_instamart",
        txType: "lock",
        note: `Locked for ${it.qty}x ${it.name}`,
        postings: buildLockPostings(it.memberId, it.qty * it.price),
      });
    }
    await seedLedgerTx(tx, {
      idempotencyKey: "seed_late_cancel_bi_pi_4",
      circleId: "cir_palasia_instamart",
      txType: "late_cancel_deduct",
      note: "Post-order late cancel real cost for Eggoz Nutrition White Eggs",
      postings: buildLateCancelDeductionPostings("user_kabir", "cir_palasia_instamart", 5400),
    });
    await tx.execute(
      `INSERT INTO takeover_offers (id, basket_item_id, circle_id, original_member_id, real_cost_paise, expires_at, status, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, 'open', $7)`,
      ["to_palasia_eggs", "bi_pi_4", "cir_palasia_instamart", "user_kabir", 5400, iso(5), iso(-1)]
    );

    // 4. Bhawarkuan CONFIRMING circle with open dispute
    await tx.execute(
      `INSERT INTO circles (
        id, host_id, title, locality, platform, threshold_paise, delivery_fee_paise, small_cart_fee_paise,
        status, radius_meters, center_lat, center_lng, pickup_lat, pickup_lng, pickup_landmark,
        women_safety_only, closes_at, ordered_at, delivered_at, auto_confirm_at, created_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21)`,
      [
        "cir_bhawarkuan_confirm",
        "user_kabir",
        "Bhawarkuan BRTS Chai & Nimbu",
        "Bhawarkuan",
        "zepto",
        14900,
        3000,
        2000,
        "CONFIRMING",
        300,
        22.6924,
        75.8676,
        22.6924,
        75.8676,
        "Bhawarkuan BRTS Stop (iBus Shelter)",
        0,
        iso(-10),
        iso(-25),
        iso(-8),
        iso(112),
        iso(-35),
      ]
    );
    await tx.execute(
      "INSERT INTO circle_members (id, circle_id, user_id, role, member_lat, member_lng, checked_in_at, check_in_method, confirmed_handover_at, joined_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)",
      ["cm_bk_kabir", "cir_bhawarkuan_confirm", "user_kabir", "host", 22.6924, 75.8676, iso(-26), "gps", iso(-7), iso(-35)]
    );
    await tx.execute(
      "INSERT INTO circle_members (id, circle_id, user_id, role, member_lat, member_lng, checked_in_at, check_in_method, confirmed_handover_at, joined_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)",
      ["cm_bk_rohan", "cir_bhawarkuan_confirm", "user_rohan", "member", 22.6928, 75.868, iso(-26), "gps", null, iso(-32)]
    );
    await tx.execute(
      "INSERT INTO basket_items (id, circle_id, member_id, catalog_item_id, name, pack_size, qty, unit_price_paise, status, updated_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'active', $9)",
      ["bi_bk_1", "cir_bhawarkuan_confirm", "user_kabir", "tata-tea-gold-100g", "Tata Tea Gold", "100 g", 2, 6800, iso(-30)]
    );
    await seedLedgerTx(tx, {
      idempotencyKey: "seed_lock_bi_bk_1",
      circleId: "cir_bhawarkuan_confirm",
      txType: "lock",
      note: "Locked for 2x Tata Tea Gold",
      postings: buildLockPostings("user_kabir", 13600),
    });
    await tx.execute(
      "INSERT INTO basket_items (id, circle_id, member_id, catalog_item_id, name, pack_size, qty, unit_price_paise, status, updated_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'active', $9)",
      ["bi_bk_2", "cir_bhawarkuan_confirm", "user_rohan", "lemon-4pcs", "Fresh Nimbu", "4 pcs", 1, 2000, iso(-29)]
    );
    await seedLedgerTx(tx, {
      idempotencyKey: "seed_lock_bi_bk_2",
      circleId: "cir_bhawarkuan_confirm",
      txType: "lock",
      note: "Locked for 1x Fresh Nimbu",
      postings: buildLockPostings("user_rohan", 2000),
    });
    await tx.execute(
      `INSERT INTO disputes (id, circle_id, basket_item_id, raised_by_user_id, reason, status, created_at)
       VALUES ($1, $2, $3, $4, $5, 'open', $6)`,
      ["disp_seed_bk", "cir_bhawarkuan_confirm", "bi_bk_2", "user_rohan", "Only 2 lemons arrived in the pack instead of 4.", iso(-5)]
    );
  });
}

const globalForDb = globalThis as unknown as {
  __cartcircleAdapter?: DbAdapter;
  __cartcircleReadyPromise?: Promise<DbAdapter>;
};

export async function getDbAdapter(): Promise<DbAdapter> {
  if (globalForDb.__cartcircleReadyPromise) {
    return globalForDb.__cartcircleReadyPromise;
  }

  globalForDb.__cartcircleReadyPromise = (async () => {
    let adapter: DbAdapter;
    if (process.env.DATABASE_URL) {
      const pool = new Pool({
        connectionString: process.env.DATABASE_URL,
        ssl: process.env.DATABASE_URL.includes("localhost")
          ? false
          : { rejectUnauthorized: false },
        max: 5,
      });
      adapter = createPgAdapter(pool);
    } else {
      const defaultLocal = process.env.DATA_DIR
        ? path.join(process.env.DATA_DIR, "cartcircle.db")
        : process.env.VERCEL
          ? "/tmp/.cartcircle-local.db"
          : path.join(process.cwd(), ".cartcircle-local.db");
      const targetPath = process.env.LOCAL_DB_PATH ?? defaultLocal;
      const sqliteDb = new DatabaseSync(targetPath);
      sqliteDb.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;");
      adapter = createSqliteAdapter(sqliteDb);
    }

    await initSchemaOnAdapter(adapter);
    await ensureSeeded(adapter);
    globalForDb.__cartcircleAdapter = adapter;
    return adapter;
  })();

  return globalForDb.__cartcircleReadyPromise;
}
