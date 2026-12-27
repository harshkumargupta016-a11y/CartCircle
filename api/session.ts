import type { Request, Response } from "express";
import jwt from "jsonwebtoken";
import type { AppUserSummary } from "../shared/types";
import { getDbAdapter, type DbAdapter } from "./db";

export const SESSION_JWT_COOKIE = "cc_session";
export const DEMO_USER_COOKIE = "cc_user_id";

function getJwtSecret(): string {
  return process.env.JWT_SECRET ?? "cartcircle-indore-dev-jwt-secret-change-in-prod";
}

export function signSessionToken(userId: string): string {
  return jwt.sign({ sub: userId }, getJwtSecret(), { expiresIn: "7d" });
}

export function verifySessionToken(token: string): string | null {
  try {
    const decoded = jwt.verify(token, getJwtSecret()) as { sub?: string };
    return typeof decoded?.sub === "string" ? decoded.sub : null;
  } catch {
    return null;
  }
}

export function setAuthCookie(res: Response, userId: string): void {
  const token = signSessionToken(userId);
  const isProd = process.env.NODE_ENV === "production" || process.env.VERCEL === "1";

  res.cookie(SESSION_JWT_COOKIE, token, {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    secure: isProd,
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
}

export function clearAuthCookies(res: Response): void {
  res.clearCookie(SESSION_JWT_COOKIE, { path: "/" });
  res.clearCookie(DEMO_USER_COOKIE, { path: "/" });
}

export async function getSeededDb(): Promise<DbAdapter> {
  return getDbAdapter();
}

export async function getActiveUser(db: DbAdapter, req: Request): Promise<AppUserSummary | null> {
  const jwtCookie =
    typeof req.cookies?.[SESSION_JWT_COOKIE] === "string"
      ? req.cookies[SESSION_JWT_COOKIE]
      : undefined;
  const demoCookie =
    typeof req.cookies?.[DEMO_USER_COOKIE] === "string"
      ? req.cookies[DEMO_USER_COOKIE]
      : undefined;

  const jwtUserId = jwtCookie ? verifySessionToken(jwtCookie) : null;
  const candidateId = jwtUserId || demoCookie;
  if (!candidateId) return null;

  const row = await db.queryOne<{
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
  }>(
    `SELECT id, first_name, locality, lat, lng, trust_score, strikes,
            reliable_payer_badge, on_time_pickup_badge, women_safety_only, dpdp_consented_at
     FROM users WHERE id = $1 AND deleted_at IS NULL`,
    [candidateId]
  );

  if (!row) return null;
  return {
    id: row.id,
    firstName: row.first_name,
    locality: row.locality,
    lat: Number(row.lat),
    lng: Number(row.lng),
    trustScore: Number(row.trust_score),
    strikes: Number(row.strikes),
    reliablePayerBadge: Boolean(row.reliable_payer_badge),
    onTimePickupBadge: Boolean(row.on_time_pickup_badge),
    womenSafetyOnly: Boolean(row.women_safety_only),
    dpdpConsentedAt: row.dpdp_consented_at,
  };
}

export async function listDemoUsers(db: DbAdapter): Promise<AppUserSummary[]> {
  const rows = await db.query<{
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
  }>(
    `SELECT id, first_name, locality, lat, lng, trust_score, strikes,
            reliable_payer_badge, on_time_pickup_badge, women_safety_only, dpdp_consented_at
     FROM users WHERE deleted_at IS NULL ORDER BY created_at ASC`
  );

  return rows.map((row) => ({
    id: row.id,
    firstName: row.first_name,
    locality: row.locality,
    lat: Number(row.lat),
    lng: Number(row.lng),
    trustScore: Number(row.trust_score),
    strikes: Number(row.strikes),
    reliablePayerBadge: Boolean(row.reliable_payer_badge),
    onTimePickupBadge: Boolean(row.on_time_pickup_badge),
    womenSafetyOnly: Boolean(row.women_safety_only),
    dpdpConsentedAt: row.dpdp_consented_at,
  }));
}
