import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { authProvider } from "@/providers/auth";
import { getActiveUser, getSeededDb, listDemoUsers, SESSION_COOKIE } from "@/server/session";
import { handleApiError } from "@/server/http";
import { topupWalletSandbox } from "@/server/services/wallet-service";
import { runInTransaction } from "@/db/local-db";

const LocalityCoords: Record<string, { lat: number; lng: number }> = {
  "Vijay Nagar": { lat: 22.7532, lng: 75.8937 },
  "DAVV Campus": { lat: 22.6889, lng: 75.8758 },
  Palasia: { lat: 22.7248, lng: 75.8879 },
  Bhawarkuan: { lat: 22.6924, lng: 75.8676 },
};

const AuthActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("request_otp"), phone: z.string().min(10).max(15) }),
  z.object({
    action: z.literal("verify_otp"),
    challengeId: z.string().min(2),
    otp: z.string().min(4).max(6),
    firstName: z.string().min(2).max(24),
    locality: z.enum(["Vijay Nagar", "DAVV Campus", "Palasia", "Bhawarkuan"]),
    womenSafetyOnly: z.boolean().optional(),
    dpdpConsent: z.literal(true),
  }),
  z.object({ action: z.literal("switch_user"), userId: z.string().min(2) }),
  z.object({ action: z.literal("update_safety"), womenSafetyOnly: z.boolean() }),
  z.object({ action: z.literal("delete_account") }),
]);

export async function GET() {
  try {
    const db = getSeededDb();
    const user = await getActiveUser(db);
    const demoUsers = listDemoUsers(db);
    return NextResponse.json({
      user,
      demoUsers,
      authProvider: authProvider.providerName,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const db = getSeededDb();
    const body = AuthActionSchema.parse(await req.json());

    if (body.action === "request_otp") {
      const challenge = await authProvider.requestOtp(body.phone);
      return NextResponse.json(challenge);
    }

    if (body.action === "switch_user") {
      const target = db
        .prepare("SELECT id, first_name FROM users WHERE id = ? AND deleted_at IS NULL")
        .get(body.userId) as { id: string; first_name: string } | undefined;
      if (!target) {
        return NextResponse.json({ error: "Demo user not found." }, { status: 404 });
      }
      const res = NextResponse.json({ ok: true, userId: target.id, firstName: target.first_name });
      res.cookies.set(SESSION_COOKIE, target.id, { path: "/", httpOnly: false, sameSite: "lax" });
      return res;
    }

    if (body.action === "verify_otp") {
      const verified = await authProvider.verifyOtp(body.challengeId, body.otp);
      if (!verified.verified) {
        return NextResponse.json({ error: "Invalid OTP. Use demo OTP 4242." }, { status: 401 });
      }

      const coords = LocalityCoords[body.locality];
      const existing = db
        .prepare("SELECT id FROM users WHERE phone_hash = ? AND deleted_at IS NULL")
        .get(verified.phoneHash) as { id: string } | undefined;

      let userId = existing?.id;
      const nowIso = new Date().toISOString();

      if (!userId) {
        userId = `user_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
        db.prepare(
          `INSERT INTO users (
            id, phone_hash, first_name, locality, lat, lng, trust_score, strikes,
            reliable_payer_badge, on_time_pickup_badge, women_safety_only, dpdp_consented_at, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, 90, 0, 1, 1, ?, ?, ?)`
        ).run(
          userId,
          verified.phoneHash,
          body.firstName.trim(),
          body.locality,
          coords.lat,
          coords.lng,
          body.womenSafetyOnly ? 1 : 0,
          nowIso,
          nowIso
        );
        await topupWalletSandbox(db, {
          userId,
          amountPaise: 25000,
          upiHandle: `${body.firstName.toLowerCase()}@okaxis`,
          idempotencyKey: `welcome_${userId}`,
        });
      }

      const res = NextResponse.json({ ok: true, userId });
      res.cookies.set(SESSION_COOKIE, userId, { path: "/", httpOnly: false, sameSite: "lax" });
      return res;
    }

    const active = await getActiveUser(db);
    if (!active) return NextResponse.json({ error: "Not signed in." }, { status: 401 });

    if (body.action === "update_safety") {
      db.prepare("UPDATE users SET women_safety_only = ? WHERE id = ?").run(
        body.womenSafetyOnly ? 1 : 0,
        active.id
      );
      return NextResponse.json({ ok: true });
    }

    if (body.action === "delete_account") {
      runInTransaction(db, () => {
        db.prepare(
          "UPDATE users SET first_name = 'DeletedUser', phone_hash = ?, deleted_at = ? WHERE id = ?"
        ).run(`deleted_${active.id}_${Date.now()}`, new Date().toISOString(), active.id);
      });
      const res = NextResponse.json({ ok: true, deleted: true });
      res.cookies.delete(SESSION_COOKIE);
      return res;
    }

    return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  } catch (err) {
    return handleApiError(err);
  }
}

