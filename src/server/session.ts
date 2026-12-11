import { cookies } from "next/headers";
import type { DatabaseSync } from "node:sqlite";
import { getDb } from "@/db/local-db";
import { ensureSeeded } from "@/db/seed";

export const SESSION_COOKIE = "cc_user_id";

export interface SessionUser {
  id: string;
  firstName: string;
  locality: string;
  lat: number;
  lng: number;
  trustScore: number;
  strikes: number;
  reliablePayerBadge: boolean;
  onTimePickupBadge: boolean;
  womenSafetyOnly: boolean;
  dpdpConsentedAt: string | null;
}

export function getSeededDb(): DatabaseSync {
  const db = getDb();
  ensureSeeded(db);
  return db;
}

export async function getActiveUser(db: DatabaseSync): Promise<SessionUser | null> {
  const cookieStore = await cookies();
  const rawId = cookieStore.get(SESSION_COOKIE)?.value;
  const candidateId = rawId || "user_aarav";

  const row = db
    .prepare(
      `SELECT id, first_name, locality, lat, lng, trust_score, strikes,
              reliable_payer_badge, on_time_pickup_badge, women_safety_only, dpdp_consented_at
       FROM users WHERE id = ? AND deleted_at IS NULL`
    )
    .get(candidateId) as
    | {
        id: string;
        first_name: string;
        locality: string;
        lat: number;
        lng: number;
        trust_score: number;
        strikes: number;
        reliable_payer_badge: number;
        on_time_pickup_badge: number;
        women_safety_only: number;
        dpdp_consented_at: string | null;
      }
    | undefined;

  if (!row) return null;
  return {
    id: row.id,
    firstName: row.first_name,
    locality: row.locality,
    lat: row.lat,
    lng: row.lng,
    trustScore: row.trust_score,
    strikes: row.strikes,
    reliablePayerBadge: Boolean(row.reliable_payer_badge),
    onTimePickupBadge: Boolean(row.on_time_pickup_badge),
    womenSafetyOnly: Boolean(row.women_safety_only),
    dpdpConsentedAt: row.dpdp_consented_at,
  };
}

export function listDemoUsers(db: DatabaseSync): SessionUser[] {
  const rows = db
    .prepare(
      `SELECT id, first_name, locality, lat, lng, trust_score, strikes,
              reliable_payer_badge, on_time_pickup_badge, women_safety_only, dpdp_consented_at
       FROM users WHERE deleted_at IS NULL ORDER BY created_at ASC`
    )
    .all() as Array<{
    id: string;
    first_name: string;
    locality: string;
    lat: number;
    lng: number;
    trust_score: number;
    strikes: number;
    reliable_payer_badge: number;
    on_time_pickup_badge: number;
    women_safety_only: number;
    dpdp_consented_at: string | null;
  }>;

  return rows.map((row) => ({
    id: row.id,
    firstName: row.first_name,
    locality: row.locality,
    lat: row.lat,
    lng: row.lng,
    trustScore: row.trust_score,
    strikes: row.strikes,
    reliablePayerBadge: Boolean(row.reliable_payer_badge),
    onTimePickupBadge: Boolean(row.on_time_pickup_badge),
    womenSafetyOnly: Boolean(row.women_safety_only),
    dpdpConsentedAt: row.dpdp_consented_at,
  }));
}

