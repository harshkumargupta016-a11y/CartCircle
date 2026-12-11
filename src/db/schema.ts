import {
  pgTable,
  text,
  integer,
  boolean,
  timestamp,
  customType,
  uniqueIndex,
  jsonb,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

/**
 * PostGIS geography(Point, 4326) custom type for radius queries via ST_DWithin.
 */
export const geographyPoint = customType<{
  data: { lat: number; lng: number };
  driverData: string;
}>({
  dataType() {
    return "geography(Point, 4326)";
  },
  toDriver(value) {
    return `SRID=4326;POINT(${value.lng} ${value.lat})`;
  },
  fromDriver(value) {
    // Expects WKT or GeoJSON string when cast via ST_AsText
    const match = /POINT\(([-\d.]+)\s+([-\d.]+)\)/.exec(String(value));
    if (!match) return { lat: 22.7196, lng: 75.8577 };
    return { lng: Number(match[1]), lat: Number(match[2]) };
  },
});

export const users = pgTable("users", {
  id: text("id").primaryKey(),
  phoneHash: text("phone_hash").notNull().unique(),
  firstName: text("first_name").notNull(),
  locality: text("locality").notNull(),
  homeLocation: geographyPoint("home_location").notNull(),
  trustScore: integer("trust_score").notNull().default(90),
  strikes: integer("strikes").notNull().default(0),
  reliablePayerBadge: boolean("reliable_payer_badge").notNull().default(true),
  onTimePickupBadge: boolean("on_time_pickup_badge").notNull().default(true),
  womenSafetyOnly: boolean("women_safety_only").notNull().default(false),
  dpdpConsentedAt: timestamp("dpdp_consented_at", { withTimezone: true }),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const circles = pgTable("circles", {
  id: text("id").primaryKey(),
  hostId: text("host_id")
    .notNull()
    .references(() => users.id),
  title: text("title").notNull(),
  locality: text("locality").notNull(),
  platform: text("platform").notNull(), // zepto | blinkit | instamart
  thresholdPaise: integer("threshold_paise").notNull(),
  deliveryFeePaise: integer("delivery_fee_paise").notNull(),
  smallCartFeePaise: integer("small_cart_fee_paise").notNull(),
  status: text("status").notNull().default("OPEN"),
  radiusMeters: integer("radius_meters").notNull(),
  centerLocation: geographyPoint("center_location").notNull(),
  pickupLocation: geographyPoint("pickup_location").notNull(),
  pickupLandmark: text("pickup_landmark").notNull(),
  womenSafetyOnly: boolean("women_safety_only").notNull().default(false),
  closesAt: timestamp("closes_at", { withTimezone: true }).notNull(),
  orderedAt: timestamp("ordered_at", { withTimezone: true }),
  deliveredAt: timestamp("delivered_at", { withTimezone: true }),
  autoConfirmAt: timestamp("auto_confirm_at", { withTimezone: true }),
  billImageUrl: text("bill_image_url"),
  billCheckJson: jsonb("bill_check_json"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const circleMembers = pgTable("circle_members", {
  id: text("id").primaryKey(),
  circleId: text("circle_id")
    .notNull()
    .references(() => circles.id),
  userId: text("user_id")
    .notNull()
    .references(() => users.id),
  role: text("role").notNull().default("member"), // host | member
  memberLocation: geographyPoint("member_location").notNull(),
  checkedInAt: timestamp("checked_in_at", { withTimezone: true }),
  checkInMethod: text("check_in_method"), // gps | manual
  confirmedHandoverAt: timestamp("confirmed_handover_at", { withTimezone: true }),
  status: text("status").notNull().default("active"),
  joinedAt: timestamp("joined_at", { withTimezone: true }).defaultNow().notNull(),
});

export const basketItems = pgTable("basket_items", {
  id: text("id").primaryKey(),
  circleId: text("circle_id")
    .notNull()
    .references(() => circles.id),
  memberId: text("member_id")
    .notNull()
    .references(() => users.id),
  catalogItemId: text("catalog_item_id").notNull(),
  name: text("name").notNull(),
  packSize: text("pack_size").notNull(),
  qty: integer("qty").notNull(),
  unitPricePaise: integer("unit_price_paise").notNull(),
  status: text("status").notNull().default("active"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const takeoverOffers = pgTable("takeover_offers", {
  id: text("id").primaryKey(),
  basketItemId: text("basket_item_id")
    .notNull()
    .references(() => basketItems.id),
  circleId: text("circle_id")
    .notNull()
    .references(() => circles.id),
  originalMemberId: text("original_member_id")
    .notNull()
    .references(() => users.id),
  claimedByMemberId: text("claimed_by_member_id").references(() => users.id),
  realCostPaise: integer("real_cost_paise").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  status: text("status").notNull().default("open"), // open | claimed | expired
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const ledgerAccounts = pgTable("ledger_accounts", {
  id: text("id").primaryKey(),
  userId: text("user_id").references(() => users.id),
  accountType: text("account_type").notNull(),
  currency: text("currency").notNull().default("INR"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const ledgerTransactions = pgTable(
  "ledger_transactions",
  {
    id: text("id").primaryKey(),
    idempotencyKey: text("idempotency_key").notNull(),
    circleId: text("circle_id").references(() => circles.id),
    txType: text("tx_type").notNull(),
    note: text("note").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [uniqueIndex("ledger_tx_idempotency_idx").on(t.idempotencyKey)]
);

export const ledgerEntries = pgTable("ledger_entries", {
  id: text("id").primaryKey(),
  transactionId: text("transaction_id")
    .notNull()
    .references(() => ledgerTransactions.id),
  accountId: text("account_id")
    .notNull()
    .references(() => ledgerAccounts.id),
  amountPaise: integer("amount_paise").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const disputes = pgTable("disputes", {
  id: text("id").primaryKey(),
  circleId: text("circle_id")
    .notNull()
    .references(() => circles.id),
  basketItemId: text("basket_item_id").references(() => basketItems.id),
  raisedByUserId: text("raised_by_user_id")
    .notNull()
    .references(() => users.id),
  reason: text("reason").notNull(),
  photoDataUrl: text("photo_data_url"),
  status: text("status").notNull().default("open"),
  resolutionNote: text("resolution_note"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const circleMessages = pgTable("circle_messages", {
  id: text("id").primaryKey(),
  circleId: text("circle_id")
    .notNull()
    .references(() => circles.id),
  userId: text("user_id")
    .notNull()
    .references(() => users.id),
  body: text("body").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

/**
 * PostGIS ST_DWithin radius filter helper for PostgreSQL queries.
 */
export function withinRadiusMetersSql(lat: number, lng: number, radiusMeters: number) {
  return sql`ST_DWithin(center_location, ST_SetSRID(ST_MakePoint(${lng}, ${lat}), 4326)::geography, ${radiusMeters})`;
}

