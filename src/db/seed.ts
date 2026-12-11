import type { DatabaseSync } from "node:sqlite";
import { getDb, runInTransaction } from "./local-db";
import {
  buildLateCancelDeductionPostings,
  buildLockPostings,
  buildTopupPostings,
} from "@/domain/ledger";
import { postLedgerEntriesTx } from "@/server/services/wallet-service";

export function ensureSeeded(db: DatabaseSync): void {
  const countRow = db.prepare("SELECT COUNT(*) AS cnt FROM users").get() as { cnt: number };
  if (Number(countRow.cnt) > 0) return;

  const now = new Date();
  const iso = (offsetMin: number) => new Date(now.getTime() + offsetMin * 60_000).toISOString();

  runInTransaction(db, () => {
    const insertUser = db.prepare(
      `INSERT INTO users (
        id, phone_hash, first_name, locality, lat, lng, trust_score, strikes,
        reliable_payer_badge, on_time_pickup_badge, women_safety_only, dpdp_consented_at, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );

    const seedUsers = [
      {
        id: "user_aarav",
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
      insertUser.run(
        u.id,
        u.phoneHash,
        u.firstName,
        u.locality,
        u.lat,
        u.lng,
        u.trustScore,
        u.strikes,
        1,
        1,
        u.womenSafetyOnly,
        iso(-1200),
        iso(-1200)
      );
      postLedgerEntriesTx(db, {
        idempotencyKey: `seed_topup_${u.id}`,
        txType: "topup",
        note: "Initial Sandbox UPI wallet balance",
        postings: buildTopupPostings(u.id, u.topupPaise),
        enforceUserNonNegative: false,
      });
    }

    // 1. Vijay Nagar OPEN circle (Rs 98 / Rs 149 — ready for reviewer to join & cross threshold!)
    db.prepare(
      `INSERT INTO circles (
        id, host_id, title, locality, platform, threshold_paise, delivery_fee_paise, small_cart_fee_paise,
        status, radius_meters, center_lat, center_lng, pickup_lat, pickup_lng, pickup_landmark,
        women_safety_only, closes_at, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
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
      iso(-4)
    );

    db.prepare(
      "INSERT INTO circle_members (id, circle_id, user_id, role, member_lat, member_lng, checked_in_at, check_in_method, joined_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"
    ).run("cm_vz_priya", "cir_vijay_zepto", "user_priya", "host", 22.7529, 75.8941, iso(-2), "gps", iso(-4));
    db.prepare(
      "INSERT INTO circle_members (id, circle_id, user_id, role, member_lat, member_lng, checked_in_at, check_in_method, joined_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"
    ).run("cm_vz_kabir", "cir_vijay_zepto", "user_kabir", "member", 22.7524, 75.8948, null, null, iso(-3));

    const vzItems = [
      { id: "bi_vz_1", memberId: "user_priya", catId: "amul-taaza-500ml", name: "Amul Taaza Toned Milk", pack: "500 ml", qty: 1, price: 2800 },
      { id: "bi_vz_2", memberId: "user_priya", catId: "britannia-brown-bread", name: "Britannia 100% Whole Wheat Bread", pack: "400 g", qty: 1, price: 5500 },
      { id: "bi_vz_3", memberId: "user_kabir", catId: "maggi-70g", name: "Maggi 2-Minute Masala Noodles", pack: "70 g", qty: 1, price: 1500 },
    ];
    for (const it of vzItems) {
      db.prepare(
        "INSERT INTO basket_items (id, circle_id, member_id, catalog_item_id, name, pack_size, qty, unit_price_paise, status, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', ?)"
      ).run(it.id, "cir_vijay_zepto", it.memberId, it.catId, it.name, it.pack, it.qty, it.price, iso(-2));
      postLedgerEntriesTx(db, {
        idempotencyKey: `seed_lock_${it.id}`,
        circleId: "cir_vijay_zepto",
        txType: "lock",
        note: `Locked for ${it.qty}x ${it.name}`,
        postings: buildLockPostings(it.memberId, it.qty * it.price),
      });
    }

    db.prepare(
      "INSERT INTO circle_messages (id, circle_id, user_id, body, created_at) VALUES (?, ?, ?, ?, ?)"
    ).run("msg_vz_1", "cir_vijay_zepto", "user_priya", "Ordering around 8:15 PM, Gate 1 par milte hain!", iso(-2));
    db.prepare(
      "INSERT INTO circle_messages (id, circle_id, user_id, body, created_at) VALUES (?, ?, ?, ?, ?)"
    ).run("msg_vz_2", "cir_vijay_zepto", "user_kabir", "Added 1 Maggi, Rs 51 more needed for free delivery.", iso(-1));

    // 2. DAVV Hostel READY_CHECK circle (Blinkit Rs 203 / Rs 199)
    db.prepare(
      `INSERT INTO circles (
        id, host_id, title, locality, platform, threshold_paise, delivery_fee_paise, small_cart_fee_paise,
        status, radius_meters, center_lat, center_lng, pickup_lat, pickup_lng, pickup_landmark,
        women_safety_only, closes_at, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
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
      iso(-6)
    );

    db.prepare(
      "INSERT INTO circle_members (id, circle_id, user_id, role, member_lat, member_lng, checked_in_at, check_in_method, joined_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"
    ).run("cm_db_rohan", "cir_davv_blinkit", "user_rohan", "host", 22.6887, 75.8755, iso(-2), "gps", iso(-6));
    db.prepare(
      "INSERT INTO circle_members (id, circle_id, user_id, role, member_lat, member_lng, checked_in_at, check_in_method, joined_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"
    ).run("cm_db_neha", "cir_davv_blinkit", "user_neha", "member", 22.6894, 75.8762, iso(-1), "manual", iso(-5));

    const dbItems = [
      { id: "bi_db_1", memberId: "user_rohan", catId: "tata-tea-gold-100g", name: "Tata Tea Gold", pack: "100 g", qty: 1, price: 6800 },
      { id: "bi_db_2", memberId: "user_rohan", catId: "amul-butter-100g", name: "Amul Pasteurised Butter", pack: "100 g", qty: 1, price: 6000 },
      { id: "bi_db_3", memberId: "user_neha", catId: "bru-sachet-pack", name: "Bru Instant Coffee Sachet Pack", pack: "24 g", qty: 1, price: 4500 },
      { id: "bi_db_4", memberId: "user_neha", catId: "maggi-70g", name: "Maggi 2-Minute Masala Noodles", pack: "70 g", qty: 2, price: 1500 },
    ];
    for (const it of dbItems) {
      db.prepare(
        "INSERT INTO basket_items (id, circle_id, member_id, catalog_item_id, name, pack_size, qty, unit_price_paise, status, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', ?)"
      ).run(it.id, "cir_davv_blinkit", it.memberId, it.catId, it.name, it.pack, it.qty, it.price, iso(-4));
      postLedgerEntriesTx(db, {
        idempotencyKey: `seed_lock_${it.id}`,
        circleId: "cir_davv_blinkit",
        txType: "lock",
        note: `Locked for ${it.qty}x ${it.name}`,
        postings: buildLockPostings(it.memberId, it.qty * it.price),
      });
    }

    // 3. Palasia ORDERED circle with a live "Up for grabs" 5-min take-over offer!
    db.prepare(
      `INSERT INTO circles (
        id, host_id, title, locality, platform, threshold_paise, delivery_fee_paise, small_cart_fee_paise,
        status, radius_meters, center_lat, center_lng, pickup_lat, pickup_lng, pickup_landmark,
        women_safety_only, closes_at, ordered_at, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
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
      iso(-12)
    );

    db.prepare(
      "INSERT INTO circle_members (id, circle_id, user_id, role, member_lat, member_lng, checked_in_at, check_in_method, joined_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"
    ).run("cm_pi_ananya", "cir_palasia_instamart", "user_ananya", "host", 22.7247, 75.8876, iso(-4), "gps", iso(-12));
    db.prepare(
      "INSERT INTO circle_members (id, circle_id, user_id, role, member_lat, member_lng, checked_in_at, check_in_method, joined_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"
    ).run("cm_pi_priya", "cir_palasia_instamart", "user_priya", "member", 22.7245, 75.8871, iso(-4), "gps", iso(-10));
    db.prepare(
      "INSERT INTO circle_members (id, circle_id, user_id, role, member_lat, member_lng, checked_in_at, check_in_method, joined_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"
    ).run("cm_pi_kabir", "cir_palasia_instamart", "user_kabir", "member", 22.7251, 75.8882, iso(-4), "manual", iso(-9));

    // Active items + 1 up_for_grabs item
    const piItems = [
      { id: "bi_pi_1", memberId: "user_ananya", catId: "curd-sachi-400g", name: "Sanchi Fresh Dahi Cup", pack: "400 g", qty: 1, price: 3800, status: "active" },
      { id: "bi_pi_2", memberId: "user_ananya", catId: "bananas-6pcs", name: "Robusta Bananas", pack: "6 pcs", qty: 1, price: 3600, status: "active" },
      { id: "bi_pi_3", memberId: "user_priya", catId: "amul-taaza-500ml", name: "Amul Taaza Toned Milk", pack: "500 ml", qty: 1, price: 2800, status: "active" },
      { id: "bi_pi_4", memberId: "user_kabir", catId: "eggoz-6pcs", name: "Eggoz Nutrition White Eggs", pack: "6 pcs", qty: 1, price: 5400, status: "up_for_grabs" },
    ];
    for (const it of piItems) {
      db.prepare(
        "INSERT INTO basket_items (id, circle_id, member_id, catalog_item_id, name, pack_size, qty, unit_price_paise, status, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
      ).run(it.id, "cir_palasia_instamart", it.memberId, it.catId, it.name, it.pack, it.qty, it.price, it.status, iso(-2));
      postLedgerEntriesTx(db, {
        idempotencyKey: `seed_lock_${it.id}`,
        circleId: "cir_palasia_instamart",
        txType: "lock",
        note: `Locked for ${it.qty}x ${it.name}`,
        postings: buildLockPostings(it.memberId, it.qty * it.price),
      });
    }
    postLedgerEntriesTx(db, {
      idempotencyKey: "seed_late_cancel_bi_pi_4",
      circleId: "cir_palasia_instamart",
      txType: "late_cancel_deduct",
      note: "Post-order late cancel real cost for Eggoz Nutrition White Eggs",
      postings: buildLateCancelDeductionPostings("user_kabir", "cir_palasia_instamart", 5400),
    });
    db.prepare(
      `INSERT INTO takeover_offers (id, basket_item_id, circle_id, original_member_id, real_cost_paise, expires_at, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'open', ?)`
    ).run("to_palasia_eggs", "bi_pi_4", "cir_palasia_instamart", "user_kabir", 5400, iso(5), iso(-1));

    // 4. Bhawarkuan CONFIRMING circle with an open item-level dispute for Admin queue
    db.prepare(
      `INSERT INTO circles (
        id, host_id, title, locality, platform, threshold_paise, delivery_fee_paise, small_cart_fee_paise,
        status, radius_meters, center_lat, center_lng, pickup_lat, pickup_lng, pickup_landmark,
        women_safety_only, closes_at, ordered_at, delivered_at, auto_confirm_at, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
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
      iso(-35)
    );
    db.prepare(
      "INSERT INTO circle_members (id, circle_id, user_id, role, member_lat, member_lng, checked_in_at, check_in_method, confirmed_handover_at, joined_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
    ).run("cm_bk_kabir", "cir_bhawarkuan_confirm", "user_kabir", "host", 22.6924, 75.8676, iso(-26), "gps", iso(-7), iso(-35));
    db.prepare(
      "INSERT INTO circle_members (id, circle_id, user_id, role, member_lat, member_lng, checked_in_at, check_in_method, confirmed_handover_at, joined_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
    ).run("cm_bk_rohan", "cir_bhawarkuan_confirm", "user_rohan", "member", 22.6928, 75.868, iso(-26), "gps", null, iso(-32));

    db.prepare(
      "INSERT INTO basket_items (id, circle_id, member_id, catalog_item_id, name, pack_size, qty, unit_price_paise, status, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', ?)"
    ).run("bi_bk_1", "cir_bhawarkuan_confirm", "user_kabir", "tata-tea-gold-100g", "Tata Tea Gold", "100 g", 2, 6800, iso(-30));
    postLedgerEntriesTx(db, {
      idempotencyKey: "seed_lock_bi_bk_1",
      circleId: "cir_bhawarkuan_confirm",
      txType: "lock",
      note: "Locked for 2x Tata Tea Gold",
      postings: buildLockPostings("user_kabir", 13600),
    });
    db.prepare(
      "INSERT INTO basket_items (id, circle_id, member_id, catalog_item_id, name, pack_size, qty, unit_price_paise, status, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', ?)"
    ).run("bi_bk_2", "cir_bhawarkuan_confirm", "user_rohan", "lemon-4pcs", "Fresh Nimbu", "4 pcs", 1, 2000, iso(-29));
    postLedgerEntriesTx(db, {
      idempotencyKey: "seed_lock_bi_bk_2",
      circleId: "cir_bhawarkuan_confirm",
      txType: "lock",
      note: "Locked for 1x Fresh Nimbu",
      postings: buildLockPostings("user_rohan", 2000),
    });

    db.prepare(
      `INSERT INTO disputes (id, circle_id, basket_item_id, raised_by_user_id, reason, status, created_at)
       VALUES (?, ?, ?, ?, ?, 'open', ?)`
    ).run(
      "disp_seed_bk",
      "cir_bhawarkuan_confirm",
      "bi_bk_2",
      "user_rohan",
      "Only 2 lemons arrived in the pack instead of 4.",
      iso(-5)
    );
  });
}

// Run when invoked directly via `npm run db:seed`
const isDirectRun =
  typeof process !== "undefined" &&
  process.argv[1] &&
  process.argv[1].toLowerCase().includes("seed");

if (isDirectRun) {
  const db = getDb();
  ensureSeeded(db);
  console.log("CartCircle Indore seed complete.");
}

