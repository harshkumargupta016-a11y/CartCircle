import crypto from "node:crypto";
import { Router, type NextFunction, type Request, type Response } from "express";
import { Resend } from "resend";
import { z } from "zod";
import {
  clearAuthCookies,
  DEMO_USER_COOKIE,
  getActiveUser,
  getSeededDb,
  listDemoUsers,
  setAuthCookie,
} from "../session";
import { topupWalletSandbox } from "../services/wallet-service";

const LocalityCoords: Record<string, { lat: number; lng: number }> = {
  "Vijay Nagar": { lat: 22.7532, lng: 75.8937 },
  "DAVV Campus": { lat: 22.6889, lng: 75.8758 },
  Palasia: { lat: 22.7248, lng: 75.8879 },
  Bhawarkuan: { lat: 22.6924, lng: 75.8676 },
};

const OTP_TTL_MS = 5 * 60_000; // 5 minutes
const MAX_OTP_ATTEMPTS = 5;

function sha256Hex(value: string): string {
  return crypto.createHash("sha256").update(value).digest("hex");
}

function isMockAuthActive(): boolean {
  return process.env.USE_MOCK_AUTH === "true" || !process.env.RESEND_API_KEY;
}

type AsyncHandler = (req: Request, res: Response, next: NextFunction) => Promise<void>;
const asyncRoute =
  (fn: AsyncHandler) =>
  (req: Request, res: Response, next: NextFunction): void => {
    fn(req, res, next).catch(next);
  };

const SendOtpSchema = z.object({
  email: z.string().email("Enter a valid email address."),
});

const VerifyOtpSchema = z.object({
  email: z.string().email("Enter a valid email address."),
  otp: z.string().min(4).max(6),
  firstName: z.string().min(2).max(24).optional(),
  locality: z.enum(["Vijay Nagar", "DAVV Campus", "Palasia", "Bhawarkuan"]).optional(),
  womenSafetyOnly: z.boolean().optional(),
  dpdpConsent: z.boolean().optional(),
});

const LegacyAuthActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("switch_user"), userId: z.string().min(2) }),
  z.object({ action: z.literal("update_safety"), womenSafetyOnly: z.boolean() }),
  z.object({ action: z.literal("delete_account") }),
]);

export const authRouter = Router();

authRouter.get(
  "/",
  asyncRoute(async (req, res) => {
    const db = await getSeededDb();
    const user = await getActiveUser(db, req);
    const demoUsers = await listDemoUsers(db);
    res.json({
      user,
      demoUsers,
      mockAuth: isMockAuthActive(),
      authProvider: isMockAuthActive()
        ? "Mock Email OTP (demo code 4242) + Resend ready"
        : "Resend Email OTP (SHA-256 + JWT)",
    });
  })
);

authRouter.post(
  "/send-otp",
  asyncRoute(async (req, res) => {
    const db = await getSeededDb();
    const { email } = SendOtpSchema.parse(req.body);
    const normalizedEmail = email.trim().toLowerCase();
    const mockMode = isMockAuthActive();

    const otpCode = mockMode ? "4242" : String(crypto.randomInt(100000, 999999));
    const otpHash = sha256Hex(`${normalizedEmail}:${otpCode}`);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + OTP_TTL_MS).toISOString();
    const id = `otp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

    await db.execute(
      `INSERT INTO email_otps (id, email, otp_hash, attempts, expires_at, created_at)
       VALUES ($1, $2, $3, 0, $4, $5)`,
      [id, normalizedEmail, otpHash, expiresAt, now.toISOString()]
    );

    if (!mockMode && process.env.RESEND_API_KEY) {
      const resend = new Resend(process.env.RESEND_API_KEY);
      const fromEmail = process.env.RESEND_FROM_EMAIL ?? "onboarding@resend.dev";
      const sendResult = await resend.emails.send({
        from: fromEmail,
        to: normalizedEmail,
        subject: "Your CartCircle verification code",
        html: `<p>Your CartCircle verification code is <strong>${otpCode}</strong>. It expires in 5 minutes.</p>`,
      });
      if (sendResult.error) {
        res.status(502).json({ error: `Email delivery failed: ${sendResult.error.message}` });
        return;
      }
    }

    res.json({
      ok: true,
      email: normalizedEmail,
      mockMode,
      demoOtpHint: mockMode ? "4242" : undefined,
      expiresInSeconds: 300,
    });
  })
);

authRouter.post(
  "/verify-otp",
  asyncRoute(async (req, res) => {
    const db = await getSeededDb();
    const body = VerifyOtpSchema.parse(req.body);
    const normalizedEmail = body.email.trim().toLowerCase();
    const enteredOtp = body.otp.trim();
    const mockMode = isMockAuthActive();

    const otpRow = await db.queryOne<{
      id: string;
      otp_hash: string;
      attempts: number;
      expires_at: string;
      consumed_at: string | null;
    }>(
      `SELECT id, otp_hash, attempts, expires_at, consumed_at
       FROM email_otps
       WHERE email = $1 AND consumed_at IS NULL
       ORDER BY created_at DESC
       LIMIT 1`,
      [normalizedEmail]
    );

    if (!mockMode || enteredOtp !== "4242") {
      if (!otpRow) {
        res.status(401).json({ error: "No active OTP found for this email. Request a new code." });
        return;
      }
      if (Number(otpRow.attempts) >= MAX_OTP_ATTEMPTS) {
        res.status(429).json({ error: "Maximum 5 OTP attempts reached. Request a new code." });
        return;
      }
      if (new Date(otpRow.expires_at).getTime() <= Date.now()) {
        res.status(401).json({ error: "OTP has expired (5-minute limit). Request a new code." });
        return;
      }

      const expectedHash = sha256Hex(`${normalizedEmail}:${enteredOtp}`);
      if (expectedHash !== otpRow.otp_hash) {
        await db.execute("UPDATE email_otps SET attempts = attempts + 1 WHERE id = $1", [otpRow.id]);
        const remaining = Math.max(0, MAX_OTP_ATTEMPTS - (Number(otpRow.attempts) + 1));
        res.status(401).json({
          error: `Incorrect OTP. ${remaining} attempt${remaining === 1 ? "" : "s"} remaining.`,
        });
        return;
      }

      await db.execute("UPDATE email_otps SET consumed_at = $1 WHERE id = $2", [
        new Date().toISOString(),
        otpRow.id,
      ]);
    } else if (otpRow) {
      await db.execute("UPDATE email_otps SET consumed_at = $1 WHERE id = $2", [
        new Date().toISOString(),
        otpRow.id,
      ]);
    }

    const existingUser = await db.queryOne<{ id: string; first_name: string }>(
      "SELECT id, first_name FROM users WHERE email = $1 AND deleted_at IS NULL",
      [normalizedEmail]
    );

    let userId = existingUser?.id;
    let firstName = existingUser?.first_name;

    if (!userId) {
      if (!body.dpdpConsent) {
        res.status(400).json({ error: "Please accept the DPDP Act 2023 consent notice to create your profile." });
        return;
      }
      const locality = body.locality ?? "Vijay Nagar";
      const coords = LocalityCoords[locality];
      firstName = body.firstName?.trim() || normalizedEmail.split("@")[0].slice(0, 20);
      userId = `user_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const nowIso = new Date().toISOString();

      await db.execute(
        `INSERT INTO users (
          id, email, phone_hash, first_name, locality, lat, lng, trust_score, strikes,
          reliable_payer_badge, on_time_pickup_badge, women_safety_only, dpdp_consented_at, created_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, 90, 0, 1, 1, $8, $9, $10)`,
        [
          userId,
          normalizedEmail,
          `eh_${sha256Hex(normalizedEmail).slice(0, 16)}`,
          firstName,
          locality,
          coords.lat,
          coords.lng,
          body.womenSafetyOnly ? 1 : 0,
          nowIso,
          nowIso,
        ]
      );

      await topupWalletSandbox(db, {
        userId,
        amountPaise: 25000,
        upiHandle: `${firstName.toLowerCase().replace(/[^a-z0-9]/g, "")}@okaxis`,
        idempotencyKey: `welcome_${userId}`,
      });
    }

    setAuthCookie(res, userId);
    res.json({ ok: true, userId, firstName });
  })
);

// Instant demo switcher, safety toggle, and DPDP data erasure
authRouter.post(
  "/",
  asyncRoute(async (req, res) => {
    const db = await getSeededDb();
    const body = LegacyAuthActionSchema.parse(req.body);

    if (body.action === "switch_user") {
      const target = await db.queryOne<{ id: string; first_name: string }>(
        "SELECT id, first_name FROM users WHERE id = $1 AND deleted_at IS NULL",
        [body.userId]
      );
      if (!target) {
        res.status(404).json({ error: "Demo user not found." });
        return;
      }
      setAuthCookie(res, target.id);
      res.cookie(DEMO_USER_COOKIE, target.id, { path: "/", httpOnly: false, sameSite: "lax" });
      res.json({ ok: true, userId: target.id, firstName: target.first_name });
      return;
    }

    const active = await getActiveUser(db, req);
    if (!active) {
      res.status(401).json({ error: "Not signed in." });
      return;
    }

    if (body.action === "update_safety") {
      await db.execute("UPDATE users SET women_safety_only = $1 WHERE id = $2", [
        body.womenSafetyOnly ? 1 : 0,
        active.id,
      ]);
      res.json({ ok: true });
      return;
    }

    if (body.action === "delete_account") {
      await db.transaction(async (tx) => {
        await tx.execute(
          "UPDATE users SET first_name = 'DeletedUser', email = NULL, phone_hash = $1, deleted_at = $2 WHERE id = $3",
          [`deleted_${active.id}_${Date.now()}`, new Date().toISOString(), active.id]
        );
      });
      clearAuthCookies(res);
      res.json({ ok: true, deleted: true });
    }
  })
);
