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

const OTP_TTL_MS = 5 * 60_000; // 5 minutes
const RESEND_COOLDOWN_MS = 60_000; // 60 seconds
const MAX_OTP_ATTEMPTS = 5;

function sha256Buffer(value: string): Buffer {
  return crypto.createHash("sha256").update(value).digest();
}

function sha256Hex(value: string): string {
  return sha256Buffer(value).toString("hex");
}

function getResendConfig(): { apiKey: string; from: string } | null {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) return null;
  const from = process.env.RESEND_FROM_EMAIL?.trim() || "onboarding@resend.dev";
  return { apiKey, from };
}

function inferLocalityLabel(lat: number, lng: number): string {
  const anchors = [
    { name: "Vijay Nagar", lat: 22.7532, lng: 75.8937 },
    { name: "DAVV Campus", lat: 22.6889, lng: 75.8758 },
    { name: "Palasia", lat: 22.7248, lng: 75.8879 },
    { name: "Bhawarkuan", lat: 22.6924, lng: 75.8676 },
  ];
  let best = anchors[0];
  let bestDist = Infinity;
  for (const a of anchors) {
    const d = (a.lat - lat) ** 2 + (a.lng - lng) ** 2;
    if (d < bestDist) {
      bestDist = d;
      best = a;
    }
  }
  return best.name;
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
  otp: z.string().regex(/^\d{6}$/, "Enter the 6-digit verification code."),
  firstName: z.string().trim().min(2).max(24).optional(),
  lat: z.number().finite().min(-90).max(90).optional(),
  lng: z.number().finite().min(-180).max(180).optional(),
  locality: z.string().trim().min(2).max(40).optional(),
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
      authProvider: "Resend Email OTP (SHA-256 + HttpOnly JWT)",
    });
  })
);

authRouter.post(
  "/send-otp",
  asyncRoute(async (req, res) => {
    const resendCfg = getResendConfig();
    if (!resendCfg) {
      res.status(500).json({
        error: "Email service is not configured. Set RESEND_API_KEY in .env.",
      });
      return;
    }

    const db = await getSeededDb();
    const { email } = SendOtpSchema.parse(req.body);
    const normalizedEmail = email.trim().toLowerCase();
    const nowMs = Date.now();

    const latestOtp = await db.queryOne<{ created_at: string }>(
      `SELECT created_at FROM email_otps
       WHERE email = $1
       ORDER BY created_at DESC
       LIMIT 1`,
      [normalizedEmail]
    );

    if (latestOtp) {
      const elapsedMs = nowMs - new Date(latestOtp.created_at).getTime();
      if (elapsedMs < RESEND_COOLDOWN_MS) {
        const retryAfterSeconds = Math.ceil((RESEND_COOLDOWN_MS - elapsedMs) / 1000);
        res.status(429).json({
          error: `Please wait ${retryAfterSeconds}s before requesting another code.`,
          retryAfterSeconds,
        });
        return;
      }
    }

    const otpCode = String(crypto.randomInt(100000, 1000000));
    const otpHash = sha256Hex(`${normalizedEmail}:${otpCode}`);
    const nowIso = new Date(nowMs).toISOString();
    const expiresAt = new Date(nowMs + OTP_TTL_MS).toISOString();
    const id = `otp_${nowMs}_${crypto.randomBytes(4).toString("hex")}`;

    await db.execute(
      `INSERT INTO email_otps (id, email, otp_hash, attempts, expires_at, created_at)
       VALUES ($1, $2, $3, 0, $4, $5)`,
      [id, normalizedEmail, otpHash, expiresAt, nowIso]
    );

    try {
      const resend = new Resend(resendCfg.apiKey);
      const sendResult = await resend.emails.send({
        from: resendCfg.from,
        to: normalizedEmail,
        subject: "Your CartCircle verification code",
        text: `Your CartCircle verification code is ${otpCode}. It expires in 5 minutes. If you did not request this, you can safely ignore this email.`,
        html: `
          <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; color: #1a2420; max-width: 440px;">
            <h2 style="color: #0B3D2E; margin-bottom: 8px;">Your CartCircle code</h2>
            <p style="margin: 0 0 16px;">Enter this 6-digit verification code to continue:</p>
            <div style="font-size: 28px; font-weight: 700; letter-spacing: 6px; background: #EAF5EE; color: #0B3D2E; padding: 14px 18px; border-radius: 10px; display: inline-block;">
              ${otpCode}
            </div>
            <p style="margin: 16px 0 0; font-size: 13px; color: #52615b;">
              This code expires in 5 minutes and can be tried up to 5 times.
            </p>
          </div>
        `,
      });
      if (sendResult.error) {
        await db.execute("DELETE FROM email_otps WHERE id = $1", [id]);
        console.error("Resend send error:", sendResult.error.message);
        res.status(502).json({
          error: `Could not send the verification email: ${sendResult.error.message}`,
        });
        return;
      }
    } catch (err) {
      await db.execute("DELETE FROM email_otps WHERE id = $1", [id]);
      const message = err instanceof Error ? err.message : "Unknown email delivery error";
      console.error("Resend send error:", message);
      res.status(502).json({
        error: "Could not send the verification email. Please check your Resend configuration and try again.",
      });
      return;
    }

    const existingUser = await db.queryOne<{ id: string }>(
      "SELECT id FROM users WHERE email = $1 AND deleted_at IS NULL",
      [normalizedEmail]
    );

    res.json({
      ok: true,
      email: normalizedEmail,
      isNewUser: !existingUser,
      cooldownSeconds: 60,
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

    const expectedBuf = sha256Buffer(`${normalizedEmail}:${enteredOtp}`);
    const storedBuf = Buffer.from(otpRow.otp_hash, "hex");
    const isMatch =
      storedBuf.length === expectedBuf.length && crypto.timingSafeEqual(storedBuf, expectedBuf);

    if (!isMatch) {
      await db.execute("UPDATE email_otps SET attempts = attempts + 1 WHERE id = $1", [otpRow.id]);
      const remaining = Math.max(0, MAX_OTP_ATTEMPTS - (Number(otpRow.attempts) + 1));
      res.status(401).json({
        error: `Incorrect OTP. ${remaining} attempt${remaining === 1 ? "" : "s"} remaining.`,
      });
      return;
    }

    const existingUser = await db.queryOne<{ id: string; first_name: string }>(
      "SELECT id, first_name FROM users WHERE email = $1 AND deleted_at IS NULL",
      [normalizedEmail]
    );

    if (!existingUser) {
      if (!body.dpdpConsent) {
        res.status(400).json({
          error: "Please accept the DPDP Act 2023 consent notice to create your profile.",
        });
        return;
      }
      if (!body.firstName) {
        res.status(400).json({ error: "Please enter your name to finish registration." });
        return;
      }
      if (body.lat === undefined || body.lng === undefined) {
        res.status(400).json({
          error: "Please set your location using your browser or by placing a pin on the map.",
        });
        return;
      }
    }

    await db.execute("UPDATE email_otps SET consumed_at = $1 WHERE id = $2", [
      new Date().toISOString(),
      otpRow.id,
    ]);

    let userId = existingUser?.id;
    let firstName = existingUser?.first_name;

    if (!userId) {
      const lat = body.lat!;
      const lng = body.lng!;
      const locality = body.locality?.trim() || inferLocalityLabel(lat, lng);
      firstName = body.firstName!.trim();
      userId = `user_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`;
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
          lat,
          lng,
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
    res.clearCookie(DEMO_USER_COOKIE, { path: "/" });
    res.json({ ok: true, userId, firstName });
  })
);

authRouter.post("/logout", (_req, res) => {
  clearAuthCookies(res);
  res.json({ ok: true });
});

// Explicit demo switcher (optional), safety toggle, and DPDP data erasure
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
