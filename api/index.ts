import crypto from "node:crypto";
import dns from "node:dns";
import net from "node:net";
import express, { type NextFunction, type Request, type Response } from "express";
import cookieParser from "cookie-parser";
import { Resend } from "resend";

dns.setDefaultResultOrder("ipv4first");
if (typeof net.setDefaultAutoSelectFamily === "function") {
  net.setDefaultAutoSelectFamily(false);
}
import { z, ZodError } from "zod";
import { BRAND_CONFIG } from "../shared/brand";
import { InvalidStateTransitionError } from "../shared/state-machine";
import { authRouter } from "./routes/auth";
import { paymentsRouter, stripeWebhookHandler, walletRouter } from "./routes/payments";
import { getActiveUser, getSeededDb } from "./session";
import { askCartCircleAssistant } from "./services/chatbot-service";
import {
  addItemToCircle,
  cancelBasketItem,
  cancelCircleHost,
  checkInReady,
  claimTakeoverOffer,
  confirmHandoverMember,
  createCircle,
  DomainRuleError,
  getCircleDetail,
  listNearbyCircles,
  lockCartHost,
  placeOrderHost,
  postCircleMessage,
  raiseDispute,
  resolveDispute,
  retryFailedOrderEmails,
  unlockCartHost,
  updatePickupLandmark,
  uploadBillAndMarkReceived,
} from "./services/circle-service";
import { InsufficientBalanceError } from "./services/wallet-service";

const app = express();
// Raw body parser MUST precede express.json() for Stripe webhook signature verification
app.post("/api/payments/webhook", express.raw({ type: "application/json" }), stripeWebhookHandler);
app.use(express.json({ limit: "6mb" }));
app.use(cookieParser());

type AsyncHandler = (req: Request, res: Response, next: NextFunction) => Promise<void>;
const asyncRoute =
  (fn: AsyncHandler) =>
  (req: Request, res: Response, next: NextFunction): void => {
    fn(req, res, next).catch(next);
  };

app.get(
  "/api/health",
  asyncRoute(async (_req, res) => {
    const db = await getSeededDb();
    res.json({
      ok: true,
      driver: db.driver,
      runtime: process.env.VERCEL ? "vercel-serverless" : "local-express",
    });
  })
);

// --- AUTH (Email OTP + Resend + JWT + Demo Switcher) ---
app.use("/api/auth", authRouter);

// --- GEMINI ASSISTANT CHATBOT ---
const ChatbotSchema = z.object({
  message: z.string().min(1).max(600),
  previousInteractionId: z.string().optional(),
});

app.post(
  "/api/chatbot",
  asyncRoute(async (req, res) => {
    const db = await getSeededDb();
    const user = await getActiveUser(db, req);
    const body = ChatbotSchema.parse(req.body);
    const reply = await askCartCircleAssistant(db, {
      user,
      message: body.message,
      previousInteractionId: body.previousInteractionId,
    });
    res.json(reply);
  })
);

// --- CIRCLES ---
const CreateCircleSchema = z.object({
  title: z.string().min(3).max(80),
  locality: z.string().min(2).max(60),
  platform: z.enum(["zepto", "blinkit", "instamart"]),
  thresholdPaise: z.number().int().min(4900).max(100000).optional(),
  windowMinutes: z.number().int().min(5).max(60).optional(),
  closesAt: z.string().datetime().optional(),
  radiusMeters: z.number().int().min(100).max(500).optional(),
  womenSafetyOnly: z.boolean().optional(),
});

app.get(
  "/api/circles",
  asyncRoute(async (req, res) => {
    const db = await getSeededDb();
    const user = await getActiveUser(db, req);
    const lat = Number(req.query.lat ?? user?.lat ?? 22.7532);
    const lng = Number(req.query.lng ?? user?.lng ?? 75.8937);
    const radius = Math.min(10000, Math.max(100, Number(req.query.radius ?? 500)));
    const womenOnly = req.query.womenOnly === "true";

    const circles = await listNearbyCircles(db, {
      lat,
      lng,
      radiusMeters: radius,
      viewerUserId: user?.id,
      womenSafetyOnly: womenOnly,
    });
    res.json({ circles });
  })
);

app.post(
  "/api/circles",
  asyncRoute(async (req, res) => {
    const db = await getSeededDb();
    const user = await getActiveUser(db, req);
    if (!user) {
      res.status(401).json({ error: "Sign in required." });
      return;
    }
    const body = CreateCircleSchema.parse(req.body);
    const circle = await createCircle(db, {
      hostUserId: user.id,
      ...body,
    });
    res.status(201).json({ circle });
  })
);

app.get(
  "/api/circles/:id",
  asyncRoute(async (req, res) => {
    const db = await getSeededDb();
    const user = await getActiveUser(db, req);
    const circle = await getCircleDetail(db, String(req.params.id), user?.id);
    res.json({ circle });
  })
);

const AddItemSchema = z
  .object({
    catalogItemId: z.string().min(2).optional(),
    name: z.string().trim().min(2).max(80).optional(),
    packSize: z.string().trim().min(1).max(40).optional(),
    unitPricePaise: z.number().int().min(100).max(500000).optional(),
    productUrl: z.string().trim().max(500).optional().nullable(),
    qty: z.number().int().min(1).max(10).default(1),
    idempotencyKey: z.string().min(4),
  })
  .refine(
    (d) =>
      Boolean(d.catalogItemId) ||
      (Boolean(d.name) && Boolean(d.packSize) && typeof d.unitPricePaise === "number"),
    { message: "Provide either a catalog item or custom item name, pack size, and price." }
  );

app.post(
  "/api/circles/:id/items",
  asyncRoute(async (req, res) => {
    const db = await getSeededDb();
    const user = await getActiveUser(db, req);
    if (!user) {
      res.status(401).json({ error: "Sign in required." });
      return;
    }
    const body = AddItemSchema.parse(req.body);
    const circle = await addItemToCircle(db, {
      circleId: String(req.params.id),
      userId: user.id,
      catalogItemId: body.catalogItemId,
      name: body.name,
      packSize: body.packSize,
      unitPricePaise: body.unitPricePaise,
      productUrl: body.productUrl,
      qty: body.qty,
      idempotencyKey: body.idempotencyKey,
    });
    res.json({ circle });
  })
);

const CancelSchema = z.object({
  basketItemId: z.string().min(2),
  idempotencyKey: z.string().min(4),
});

app.post(
  "/api/circles/:id/cancel",
  asyncRoute(async (req, res) => {
    const db = await getSeededDb();
    const user = await getActiveUser(db, req);
    if (!user) {
      res.status(401).json({ error: "Sign in required." });
      return;
    }
    const body = CancelSchema.parse(req.body);
    const circle = await cancelBasketItem(db, {
      circleId: String(req.params.id),
      basketItemId: body.basketItemId,
      userId: user.id,
      idempotencyKey: body.idempotencyKey,
    });
    res.json({ circle });
  })
);

const TakeoverSchema = z.object({
  offerId: z.string().min(2),
  idempotencyKey: z.string().min(4),
});

app.post(
  "/api/circles/:id/takeover",
  asyncRoute(async (req, res) => {
    const db = await getSeededDb();
    const user = await getActiveUser(db, req);
    if (!user) {
      res.status(401).json({ error: "Sign in required." });
      return;
    }
    const body = TakeoverSchema.parse(req.body);
    const circle = await claimTakeoverOffer(db, {
      offerId: body.offerId,
      claimerUserId: user.id,
      idempotencyKey: body.idempotencyKey,
    });
    res.json({ circle });
  })
);

const CheckInSchema = z.object({
  method: z.enum(["gps", "manual"]),
  lat: z.number().optional(),
  lng: z.number().optional(),
});

app.post(
  "/api/circles/:id/checkin",
  asyncRoute(async (req, res) => {
    const db = await getSeededDb();
    const user = await getActiveUser(db, req);
    if (!user) {
      res.status(401).json({ error: "Sign in required." });
      return;
    }
    const body = CheckInSchema.parse(req.body);
    const circle = await checkInReady(db, {
      circleId: String(req.params.id),
      userId: user.id,
      method: body.method,
      lat: body.lat,
      lng: body.lng,
    });
    res.json({ circle });
  })
);

const OrderSchema = z.object({
  deliveryLocation: z.string().trim().min(2).max(200).optional(),
});

app.post(
  "/api/circles/:id/lock",
  asyncRoute(async (req, res) => {
    const db = await getSeededDb();
    const user = await getActiveUser(db, req);
    if (!user) {
      res.status(401).json({ error: "Sign in required." });
      return;
    }
    const circle = await lockCartHost(db, {
      circleId: String(req.params.id),
      hostUserId: user.id,
    });
    res.json({ circle });
  })
);

app.post(
  "/api/circles/:id/unlock",
  asyncRoute(async (req, res) => {
    const db = await getSeededDb();
    const user = await getActiveUser(db, req);
    if (!user) {
      res.status(401).json({ error: "Sign in required." });
      return;
    }
    const circle = await unlockCartHost(db, {
      circleId: String(req.params.id),
      hostUserId: user.id,
    });
    res.json({ circle });
  })
);

app.post(
  "/api/circles/:id/cancel-circle",
  asyncRoute(async (req, res) => {
    const db = await getSeededDb();
    const user = await getActiveUser(db, req);
    if (!user) {
      res.status(401).json({ error: "Sign in required." });
      return;
    }
    const circle = await cancelCircleHost(db, {
      circleId: String(req.params.id),
      hostUserId: user.id,
    });
    res.json({ circle });
  })
);

app.post(
  "/api/circles/:id/retry-emails",
  asyncRoute(async (req, res) => {
    const db = await getSeededDb();
    const user = await getActiveUser(db, req);
    if (!user) {
      res.status(401).json({ error: "Sign in required." });
      return;
    }
    const circle = await retryFailedOrderEmails(db, {
      circleId: String(req.params.id),
      hostUserId: user.id,
    });
    res.json({ circle });
  })
);

app.post(
  "/api/circles/:id/order",
  asyncRoute(async (req, res) => {
    const db = await getSeededDb();
    const user = await getActiveUser(db, req);
    if (!user) {
      res.status(401).json({ error: "Sign in required." });
      return;
    }
    const body = OrderSchema.parse(req.body ?? {});
    const circle = await placeOrderHost(db, {
      circleId: String(req.params.id),
      hostUserId: user.id,
      deliveryLocation: body.deliveryLocation,
    });
    res.json({ circle });
  })
);

const DeliverSchema = z.object({
  billImageDataUrl: z.string().min(5),
});

app.post(
  "/api/circles/:id/deliver",
  asyncRoute(async (req, res) => {
    const db = await getSeededDb();
    const user = await getActiveUser(db, req);
    if (!user) {
      res.status(401).json({ error: "Sign in required." });
      return;
    }
    const body = DeliverSchema.parse(req.body);
    const circle = await uploadBillAndMarkReceived(db, {
      circleId: String(req.params.id),
      hostUserId: user.id,
      billImageDataUrl: body.billImageDataUrl,
    });
    res.json({ circle });
  })
);

app.post(
  "/api/circles/:id/confirm",
  asyncRoute(async (req, res) => {
    const db = await getSeededDb();
    const user = await getActiveUser(db, req);
    if (!user) {
      res.status(401).json({ error: "Sign in required." });
      return;
    }
    const circle = await confirmHandoverMember(db, {
      circleId: String(req.params.id),
      userId: user.id,
    });
    res.json({ circle });
  })
);

const UpdatePickupSchema = z.object({
  landmarkId: z.string().min(2),
});

app.patch(
  "/api/circles/:id/pickup",
  asyncRoute(async (req, res) => {
    const db = await getSeededDb();
    const user = await getActiveUser(db, req);
    if (!user) {
      res.status(401).json({ error: "Sign in required." });
      return;
    }
    const body = UpdatePickupSchema.parse(req.body);
    const circle = await updatePickupLandmark(db, {
      circleId: String(req.params.id),
      hostUserId: user.id,
      landmarkId: body.landmarkId,
    });
    res.json({ circle });
  })
);

const MessageSchema = z.object({
  body: z.string().min(1).max(280),
});

app.post(
  "/api/circles/:id/messages",
  asyncRoute(async (req, res) => {
    const db = await getSeededDb();
    const user = await getActiveUser(db, req);
    if (!user) {
      res.status(401).json({ error: "Sign in required." });
      return;
    }
    const body = MessageSchema.parse(req.body);
    const message = await postCircleMessage(db, {
      circleId: String(req.params.id),
      userId: user.id,
      body: body.body,
    });
    res.status(201).json({ message });
  })
);

// --- PAYMENTS & WALLET ---
app.use("/api/payments", paymentsRouter);
app.use("/api/wallet", walletRouter);

// --- DISPUTES ---
const RaiseSchema = z.object({
  action: z.literal("raise"),
  circleId: z.string().min(2),
  basketItemId: z.string().nullable().optional(),
  reason: z.string().min(5).max(400),
  photoDataUrl: z.string().nullable().optional(),
});

const ResolveSchema = z.object({
  action: z.literal("resolve"),
  disputeId: z.string().min(2),
  resolution: z.enum(["resolved_refund", "dismissed"]),
  resolutionNote: z.string().min(3).max(300),
});

const DisputePostSchema = z.discriminatedUnion("action", [RaiseSchema, ResolveSchema]);

app.get(
  "/api/disputes",
  asyncRoute(async (req, res) => {
    const db = await getSeededDb();
    const user = await getActiveUser(db, req);

    const disputes = await db.query(
      `SELECT d.*, c.title AS circle_title, u.first_name AS raised_by_name, bi.name AS item_name
       FROM disputes d
       JOIN circles c ON c.id = d.circle_id
       JOIN users u ON u.id = d.raised_by_user_id
       LEFT JOIN basket_items bi ON bi.id = d.basket_item_id
       ORDER BY d.created_at DESC`
    );

    const myConfirmingCircles = user
      ? await db.query(
          `SELECT c.id, c.title, c.status
           FROM circles c
           JOIN circle_members cm ON cm.circle_id = c.id
           WHERE cm.user_id = $1 AND c.status IN ('ORDERED', 'DELIVERED', 'CONFIRMING')`,
          [user.id]
        )
      : [];

    const myItems = user
      ? await db.query(
          `SELECT bi.id, bi.circle_id, bi.name, bi.qty, bi.unit_price_paise
           FROM basket_items bi
           WHERE bi.member_id = $1 AND bi.status IN ('active', 'claimed')`,
          [user.id]
        )
      : [];

    res.json({ disputes, myConfirmingCircles, myItems });
  })
);

app.post(
  "/api/disputes",
  asyncRoute(async (req, res) => {
    const db = await getSeededDb();
    const user = await getActiveUser(db, req);
    if (!user) {
      res.status(401).json({ error: "Sign in required." });
      return;
    }
    const body = DisputePostSchema.parse(req.body);
    if (body.action === "raise") {
      const disputeId = await raiseDispute(db, {
        circleId: body.circleId,
        basketItemId: body.basketItemId ?? null,
        userId: user.id,
        reason: body.reason,
        photoDataUrl: body.photoDataUrl ?? null,
      });
      res.status(201).json({ disputeId });
      return;
    }
    const result = await resolveDispute(db, {
      disputeId: body.disputeId,
      resolution: body.resolution,
      resolutionNote: body.resolutionNote,
    });
    res.json(result);
  })
);

// --- SAFETY & OPS ---
const ReportSchema = z.object({
  kind: z.enum(["sos", "report", "block"]),
  circleId: z.string().nullable().optional(),
  targetUserId: z.string().nullable().optional(),
  reason: z.string().min(3).max(300),
});

app.get(
  "/api/safety",
  asyncRoute(async (_req, res) => {
    const db = await getSeededDb();
    const reports = await db.query(
      `SELECT sr.*, u1.first_name AS reporter_name, u2.first_name AS target_name
       FROM safety_reports sr
       JOIN users u1 ON u1.id = sr.reporter_user_id
       LEFT JOIN users u2 ON u2.id = sr.target_user_id
       ORDER BY sr.created_at DESC LIMIT 50`
    );

    const circles = await db.query(
      `SELECT c.id, c.title, c.locality, c.platform, c.status, c.threshold_paise, c.closes_at, u.first_name AS host_name
       FROM circles c JOIN users u ON u.id = c.host_id
       ORDER BY c.created_at DESC LIMIT 30`
    );

    const flaggedUsers = await db.query(
      "SELECT id, first_name, locality, trust_score, strikes FROM users WHERE deleted_at IS NULL AND (strikes > 0 OR trust_score < 92)"
    );

    res.json({ reports, circles, flaggedUsers });
  })
);

app.post(
  "/api/safety",
  asyncRoute(async (req, res) => {
    const db = await getSeededDb();
    const user = await getActiveUser(db, req);
    if (!user) {
      res.status(401).json({ error: "Sign in required." });
      return;
    }
    const body = ReportSchema.parse(req.body);
    const id = `sr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

    await db.transaction(async (tx) => {
      await tx.execute(
        `INSERT INTO safety_reports (id, reporter_user_id, target_user_id, circle_id, kind, reason, status, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, 'open', $7)`,
        [
          id,
          user.id,
          body.targetUserId ?? null,
          body.circleId ?? null,
          body.kind,
          body.reason.trim(),
          new Date().toISOString(),
        ]
      );

      if (body.targetUserId && (body.kind === "report" || body.kind === "sos")) {
        await tx.execute(
          "UPDATE users SET strikes = strikes + 1, trust_score = GREATEST(10, trust_score - 8) WHERE id = $1",
          [body.targetUserId]
        );
      }
    });

    res.status(201).json({ id, ok: true });
  })
);

// --- WAITLIST ---
const WaitlistSchema = z.object({
  name: z.string().min(2).max(60),
  contact: z.string().min(5).max(80),
  locality: z.string().min(2).max(80),
  roleType: z.enum(["resident", "rwa_committee", "hostel_warden", "student"]),
  notes: z.string().max(400).optional(),
});

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

app.post(
  "/api/waitlist",
  asyncRoute(async (req, res) => {
    const db = await getSeededDb();
    const body = WaitlistSchema.parse(req.body);
    const id = `wl_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`;
    const confirmToken = crypto.randomBytes(24).toString("hex");
    const createdAt = new Date().toISOString();

    await db.execute(
      `INSERT INTO waitlist_leads (id, name, contact, locality, role_type, notes, status, confirm_token, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, 'pending', $7, $8)`,
      [
        id,
        body.name.trim(),
        body.contact.trim(),
        body.locality.trim(),
        body.roleType,
        body.notes?.trim() ?? null,
        confirmToken,
        createdAt,
      ]
    );

    const host = req.get("x-forwarded-host") || req.get("host") || "localhost:3001";
    const proto = req.get("x-forwarded-proto") || req.protocol || "https";
    const confirmUrl = `${proto}://${host}/api/waitlist/confirm?token=${encodeURIComponent(confirmToken)}`;

    let emailSent = false;
    let emailError: string | null = null;
    const apiKey = process.env.RESEND_API_KEY?.trim();
    const fromEmail = process.env.RESEND_FROM_EMAIL?.trim() || "onboarding@resend.dev";
    const opsEmail = BRAND_CONFIG.supportEmail;

    if (!apiKey) {
      emailError = "RESEND_API_KEY is not configured on the server.";
    } else {
      try {
        const resend = new Resend(apiKey);
        const notesLine = body.notes?.trim() ? `<p style="margin: 0 0 8px;"><strong>Notes:</strong> ${escapeHtml(body.notes.trim())}</p>` : "";
        const sendRes = await resend.emails.send({
          from: fromEmail,
          to: opsEmail,
          subject: `New pilot waitlist request: ${body.locality.trim()}`,
          text: [
            `New CartCircle pilot waitlist request`,
            ``,
            `Name: ${body.name.trim()}`,
            `Contact: ${body.contact.trim()}`,
            `Location: ${body.locality.trim()}`,
            `Role: ${body.roleType}`,
            body.notes?.trim() ? `Notes: ${body.notes.trim()}` : "",
            ``,
            `Confirm this location: ${confirmUrl}`,
          ]
            .filter(Boolean)
            .join("\n"),
          html: `
            <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; color: #1a2420; max-width: 520px;">
              <h2 style="color: #0B3D2E; margin-bottom: 10px;">New pilot waitlist request</h2>
              <p style="margin: 0 0 6px;"><strong>Name:</strong> ${escapeHtml(body.name.trim())}</p>
              <p style="margin: 0 0 6px;"><strong>Contact:</strong> ${escapeHtml(body.contact.trim())}</p>
              <p style="margin: 0 0 6px;"><strong>Location:</strong> ${escapeHtml(body.locality.trim())}</p>
              <p style="margin: 0 0 6px;"><strong>Role:</strong> ${escapeHtml(body.roleType)}</p>
              ${notesLine}
              <div style="margin-top: 20px;">
                <a href="${confirmUrl}" style="display: inline-block; background: #0B3D2E; color: #FAF8F3; text-decoration: none; font-weight: 600; padding: 12px 20px; border-radius: 8px;">
                  Confirm this location
                </a>
              </div>
              <p style="margin-top: 14px; font-size: 12px; color: #52615b;">
                Or open: <a href="${confirmUrl}" style="color: #0B3D2E;">${confirmUrl}</a>
              </p>
            </div>
          `,
        });
        if (sendRes.error) {
          emailError = sendRes.error.message;
        } else {
          emailSent = true;
        }
      } catch (err) {
        emailError = err instanceof Error ? err.message : "Failed to send email.";
      }
    }

    res.status(201).json({ id, ok: true, emailSent, emailError });
  })
);

app.get(
  "/api/waitlist/confirm",
  asyncRoute(async (req, res) => {
    const token = typeof req.query.token === "string" ? req.query.token.trim() : "";
    if (!token) {
      res
        .status(400)
        .type("html")
        .send("<h1>Missing confirmation token</h1><p>Please use the link from your email.</p>");
      return;
    }

    const db = await getSeededDb();
    const lead = await db.queryOne<{
      id: string;
      name: string;
      contact: string;
      locality: string;
      status: string;
      confirmed_at: string | null;
    }>(
      "SELECT id, name, contact, locality, status, confirmed_at FROM waitlist_leads WHERE confirm_token = $1",
      [token]
    );

    if (!lead) {
      res
        .status(404)
        .type("html")
        .send("<h1>Invalid or expired confirmation link</h1><p>No matching waitlist request was found.</p>");
      return;
    }

    const alreadyConfirmed = lead.status === "confirmed";
    const confirmedAt = lead.confirmed_at || new Date().toISOString();

    if (!alreadyConfirmed) {
      await db.execute(
        "UPDATE waitlist_leads SET status = 'confirmed', confirmed_at = $1 WHERE id = $2",
        [confirmedAt, lead.id]
      );
    }

    res
      .status(200)
      .type("html")
      .send(`<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Location Confirmed · CartCircle</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; background: #FAF8F3; color: #12211B; margin: 0; padding: 48px 16px; }
    .card { max-width: 480px; margin: 0 auto; background: #FFFFFF; border: 1px solid #d5e2d9; border-radius: 16px; padding: 28px; }
    h1 { color: #0B3D2E; font-size: 24px; margin: 0 0 12px; }
    p { line-height: 1.5; margin: 0 0 10px; font-size: 14px; }
    .badge { display: inline-block; background: #EAF5EE; color: #0B3D2E; font-weight: 600; font-size: 12px; padding: 4px 10px; border-radius: 999px; margin-bottom: 14px; }
    a.btn { display: inline-block; margin-top: 16px; background: #0B3D2E; color: #FAF8F3; text-decoration: none; padding: 10px 18px; border-radius: 8px; font-weight: 600; font-size: 14px; }
  </style>
</head>
<body>
  <div class="card">
    <div class="badge">${alreadyConfirmed ? "Already confirmed" : "Location confirmed"}</div>
    <h1>${escapeHtml(lead.locality)}</h1>
    <p>Requested by <strong>${escapeHtml(lead.name)}</strong> (${escapeHtml(lead.contact)}).</p>
    <p>Confirmed at: ${escapeHtml(confirmedAt)}</p>
    <a class="btn" href="/about">Back to CartCircle</a>
  </div>
</body>
</html>`);
  })
);

// --- CENTRALIZED ERROR HANDLER ---
app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof ZodError) {
    res.status(400).json({ error: err.errors[0]?.message ?? "Invalid request input." });
    return;
  }
  if (err instanceof DomainRuleError) {
    res.status(err.statusCode).json({ error: err.message });
    return;
  }
  if (err instanceof InvalidStateTransitionError) {
    res.status(409).json({ error: err.message });
    return;
  }
  if (err instanceof InsufficientBalanceError) {
    res.status(402).json({ error: err.message });
    return;
  }
  console.error("Unhandled API error:", err);
  res.status(500).json({ error: "Something went wrong. Please retry." });
});

export default app;
