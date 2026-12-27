import express, { type NextFunction, type Request, type Response } from "express";
import cookieParser from "cookie-parser";
import { z, ZodError } from "zod";
import { InvalidStateTransitionError } from "../shared/state-machine";
import { runInTransaction } from "./db/local-db";
import { authProvider } from "./providers/auth";
import { getActiveUser, getSeededDb, listDemoUsers, SESSION_COOKIE } from "./session";
import {
  addItemToCircle,
  cancelBasketItem,
  checkInReady,
  claimTakeoverOffer,
  confirmHandoverMember,
  createCircle,
  DomainRuleError,
  getCircleDetail,
  listNearbyCircles,
  placeOrderHost,
  postCircleMessage,
  raiseDispute,
  resolveDispute,
  uploadBillAndMarkReceived,
} from "./services/circle-service";
import {
  getUserWalletSummary,
  InsufficientBalanceError,
  topupWalletSandbox,
} from "./services/wallet-service";

const app = express();
app.use(express.json({ limit: "6mb" }));
app.use(cookieParser());

const LocalityCoords: Record<string, { lat: number; lng: number }> = {
  "Vijay Nagar": { lat: 22.7532, lng: 75.8937 },
  "DAVV Campus": { lat: 22.6889, lng: 75.8758 },
  Palasia: { lat: 22.7248, lng: 75.8879 },
  Bhawarkuan: { lat: 22.6924, lng: 75.8676 },
};

type AsyncHandler = (req: Request, res: Response, next: NextFunction) => Promise<void> | void;
const asyncRoute =
  (fn: AsyncHandler) =>
  (req: Request, res: Response, next: NextFunction): void => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };

app.get("/api/health", (_req, res) => {
  res.json({ ok: true, runtime: process.env.VERCEL ? "vercel-serverless" : "local-express" });
});

// --- AUTH ---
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

app.get(
  "/api/auth",
  asyncRoute((req, res) => {
    const db = getSeededDb();
    const user = getActiveUser(db, req);
    const demoUsers = listDemoUsers(db);
    res.json({
      user,
      demoUsers,
      authProvider: authProvider.providerName,
    });
  })
);

app.post(
  "/api/auth",
  asyncRoute(async (req, res) => {
    const db = getSeededDb();
    const body = AuthActionSchema.parse(req.body);

    if (body.action === "request_otp") {
      const challenge = await authProvider.requestOtp(body.phone);
      res.json(challenge);
      return;
    }

    if (body.action === "switch_user") {
      const target = db
        .prepare("SELECT id, first_name FROM users WHERE id = ? AND deleted_at IS NULL")
        .get(body.userId) as { id: string; first_name: string } | undefined;
      if (!target) {
        res.status(404).json({ error: "Demo user not found." });
        return;
      }
      res.cookie(SESSION_COOKIE, target.id, { path: "/", httpOnly: false, sameSite: "lax" });
      res.json({ ok: true, userId: target.id, firstName: target.first_name });
      return;
    }

    if (body.action === "verify_otp") {
      const verified = await authProvider.verifyOtp(body.challengeId, body.otp);
      if (!verified.verified) {
        res.status(401).json({ error: "Invalid OTP. Use demo OTP 4242." });
        return;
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

      res.cookie(SESSION_COOKIE, userId, { path: "/", httpOnly: false, sameSite: "lax" });
      res.json({ ok: true, userId });
      return;
    }

    const active = getActiveUser(db, req);
    if (!active) {
      res.status(401).json({ error: "Not signed in." });
      return;
    }

    if (body.action === "update_safety") {
      db.prepare("UPDATE users SET women_safety_only = ? WHERE id = ?").run(
        body.womenSafetyOnly ? 1 : 0,
        active.id
      );
      res.json({ ok: true });
      return;
    }

    if (body.action === "delete_account") {
      runInTransaction(db, () => {
        db.prepare(
          "UPDATE users SET first_name = 'DeletedUser', phone_hash = ?, deleted_at = ? WHERE id = ?"
        ).run(`deleted_${active.id}_${Date.now()}`, new Date().toISOString(), active.id);
      });
      res.clearCookie(SESSION_COOKIE, { path: "/" });
      res.json({ ok: true, deleted: true });
    }
  })
);

// --- CIRCLES ---
const CreateCircleSchema = z.object({
  title: z.string().min(3).max(80),
  locality: z.string().min(2).max(60),
  platform: z.enum(["zepto", "blinkit", "instamart"]),
  thresholdPaise: z.number().int().min(4900).max(100000).optional(),
  windowMinutes: z.number().int().min(5).max(60).optional(),
  radiusMeters: z.number().int().min(100).max(500).optional(),
  womenSafetyOnly: z.boolean().optional(),
});

app.get(
  "/api/circles",
  asyncRoute((req, res) => {
    const db = getSeededDb();
    const user = getActiveUser(db, req);
    const lat = Number(req.query.lat ?? user?.lat ?? 22.7532);
    const lng = Number(req.query.lng ?? user?.lng ?? 75.8937);
    const radius = Math.min(500, Math.max(100, Number(req.query.radius ?? 500)));
    const womenOnly = req.query.womenOnly === "true";

    const circles = listNearbyCircles(db, {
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
  asyncRoute((req, res) => {
    const db = getSeededDb();
    const user = getActiveUser(db, req);
    if (!user) {
      res.status(401).json({ error: "Sign in required." });
      return;
    }
    const body = CreateCircleSchema.parse(req.body);
    const circle = createCircle(db, {
      hostUserId: user.id,
      ...body,
    });
    res.status(201).json({ circle });
  })
);

app.get(
  "/api/circles/:id",
  asyncRoute((req, res) => {
    const db = getSeededDb();
    const user = getActiveUser(db, req);
    const circle = getCircleDetail(db, String(req.params.id), user?.id);
    res.json({ circle });
  })
);

const AddItemSchema = z.object({
  catalogItemId: z.string().min(2),
  qty: z.number().int().min(1).max(10).default(1),
  idempotencyKey: z.string().min(4),
});

app.post(
  "/api/circles/:id/items",
  asyncRoute((req, res) => {
    const db = getSeededDb();
    const user = getActiveUser(db, req);
    if (!user) {
      res.status(401).json({ error: "Sign in required." });
      return;
    }
    const body = AddItemSchema.parse(req.body);
    const circle = addItemToCircle(db, {
      circleId: String(req.params.id),
      userId: user.id,
      catalogItemId: body.catalogItemId,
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
  asyncRoute((req, res) => {
    const db = getSeededDb();
    const user = getActiveUser(db, req);
    if (!user) {
      res.status(401).json({ error: "Sign in required." });
      return;
    }
    const body = CancelSchema.parse(req.body);
    const circle = cancelBasketItem(db, {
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
  asyncRoute((req, res) => {
    const db = getSeededDb();
    const user = getActiveUser(db, req);
    if (!user) {
      res.status(401).json({ error: "Sign in required." });
      return;
    }
    const body = TakeoverSchema.parse(req.body);
    const circle = claimTakeoverOffer(db, {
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
  asyncRoute((req, res) => {
    const db = getSeededDb();
    const user = getActiveUser(db, req);
    if (!user) {
      res.status(401).json({ error: "Sign in required." });
      return;
    }
    const body = CheckInSchema.parse(req.body);
    const circle = checkInReady(db, {
      circleId: String(req.params.id),
      userId: user.id,
      method: body.method,
      lat: body.lat,
      lng: body.lng,
    });
    res.json({ circle });
  })
);

app.post(
  "/api/circles/:id/order",
  asyncRoute((req, res) => {
    const db = getSeededDb();
    const user = getActiveUser(db, req);
    if (!user) {
      res.status(401).json({ error: "Sign in required." });
      return;
    }
    const circle = placeOrderHost(db, {
      circleId: String(req.params.id),
      hostUserId: user.id,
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
    const db = getSeededDb();
    const user = getActiveUser(db, req);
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
  asyncRoute((req, res) => {
    const db = getSeededDb();
    const user = getActiveUser(db, req);
    if (!user) {
      res.status(401).json({ error: "Sign in required." });
      return;
    }
    const circle = confirmHandoverMember(db, {
      circleId: String(req.params.id),
      userId: user.id,
    });
    res.json({ circle });
  })
);

const MessageSchema = z.object({
  body: z.string().min(1).max(280),
});

app.post(
  "/api/circles/:id/messages",
  asyncRoute((req, res) => {
    const db = getSeededDb();
    const user = getActiveUser(db, req);
    if (!user) {
      res.status(401).json({ error: "Sign in required." });
      return;
    }
    const body = MessageSchema.parse(req.body);
    const message = postCircleMessage(db, {
      circleId: String(req.params.id),
      userId: user.id,
      body: body.body,
    });
    res.status(201).json({ message });
  })
);

// --- WALLET ---
const TopupSchema = z.object({
  amountPaise: z.number().int().min(1000).max(500000),
  upiHandle: z.string().min(4).max(60),
  idempotencyKey: z.string().min(4),
});

app.get(
  "/api/wallet",
  asyncRoute((req, res) => {
    const db = getSeededDb();
    const user = getActiveUser(db, req);
    if (!user) {
      res.status(401).json({ error: "Sign in required." });
      return;
    }
    const wallet = getUserWalletSummary(db, user.id);
    res.json({ wallet });
  })
);

app.post(
  "/api/wallet",
  asyncRoute(async (req, res) => {
    const db = getSeededDb();
    const user = getActiveUser(db, req);
    if (!user) {
      res.status(401).json({ error: "Sign in required." });
      return;
    }
    const body = TopupSchema.parse(req.body);
    const result = await topupWalletSandbox(db, {
      userId: user.id,
      amountPaise: body.amountPaise,
      upiHandle: body.upiHandle,
      idempotencyKey: body.idempotencyKey,
    });
    res.json(result);
  })
);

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
  asyncRoute((req, res) => {
    const db = getSeededDb();
    const user = getActiveUser(db, req);

    const disputes = db
      .prepare(
        `SELECT d.*, c.title AS circle_title, u.first_name AS raised_by_name, bi.name AS item_name
         FROM disputes d
         JOIN circles c ON c.id = d.circle_id
         JOIN users u ON u.id = d.raised_by_user_id
         LEFT JOIN basket_items bi ON bi.id = d.basket_item_id
         ORDER BY d.created_at DESC`
      )
      .all();

    const myConfirmingCircles = user
      ? db
          .prepare(
            `SELECT c.id, c.title, c.status
             FROM circles c
             JOIN circle_members cm ON cm.circle_id = c.id
             WHERE cm.user_id = ? AND c.status IN ('ORDERED', 'DELIVERED', 'CONFIRMING')`
          )
          .all(user.id)
      : [];

    const myItems = user
      ? db
          .prepare(
            `SELECT bi.id, bi.circle_id, bi.name, bi.qty, bi.unit_price_paise
             FROM basket_items bi
             WHERE bi.member_id = ? AND bi.status IN ('active', 'claimed')`
          )
          .all(user.id)
      : [];

    res.json({ disputes, myConfirmingCircles, myItems });
  })
);

app.post(
  "/api/disputes",
  asyncRoute((req, res) => {
    const db = getSeededDb();
    const user = getActiveUser(db, req);
    if (!user) {
      res.status(401).json({ error: "Sign in required." });
      return;
    }
    const body = DisputePostSchema.parse(req.body);
    if (body.action === "raise") {
      const disputeId = raiseDispute(db, {
        circleId: body.circleId,
        basketItemId: body.basketItemId ?? null,
        userId: user.id,
        reason: body.reason,
        photoDataUrl: body.photoDataUrl ?? null,
      });
      res.status(201).json({ disputeId });
      return;
    }
    const result = resolveDispute(db, {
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
  asyncRoute((_req, res) => {
    const db = getSeededDb();
    const reports = db
      .prepare(
        `SELECT sr.*, u1.first_name AS reporter_name, u2.first_name AS target_name
         FROM safety_reports sr
         JOIN users u1 ON u1.id = sr.reporter_user_id
         LEFT JOIN users u2 ON u2.id = sr.target_user_id
         ORDER BY sr.created_at DESC LIMIT 50`
      )
      .all();

    const circles = db
      .prepare(
        `SELECT c.id, c.title, c.locality, c.platform, c.status, c.threshold_paise, c.closes_at, u.first_name AS host_name
         FROM circles c JOIN users u ON u.id = c.host_id
         ORDER BY c.created_at DESC LIMIT 30`
      )
      .all();

    const flaggedUsers = db
      .prepare(
        "SELECT id, first_name, locality, trust_score, strikes FROM users WHERE deleted_at IS NULL AND (strikes > 0 OR trust_score < 92)"
      )
      .all();

    res.json({ reports, circles, flaggedUsers });
  })
);

app.post(
  "/api/safety",
  asyncRoute((req, res) => {
    const db = getSeededDb();
    const user = getActiveUser(db, req);
    if (!user) {
      res.status(401).json({ error: "Sign in required." });
      return;
    }
    const body = ReportSchema.parse(req.body);
    const id = `sr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

    runInTransaction(db, () => {
      db.prepare(
        `INSERT INTO safety_reports (id, reporter_user_id, target_user_id, circle_id, kind, reason, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 'open', ?)`
      ).run(
        id,
        user.id,
        body.targetUserId ?? null,
        body.circleId ?? null,
        body.kind,
        body.reason.trim(),
        new Date().toISOString()
      );

      if (body.targetUserId && (body.kind === "report" || body.kind === "sos")) {
        db.prepare(
          "UPDATE users SET strikes = strikes + 1, trust_score = MAX(10, trust_score - 8) WHERE id = ?"
        ).run(body.targetUserId);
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

app.post(
  "/api/waitlist",
  asyncRoute((req, res) => {
    const db = getSeededDb();
    const body = WaitlistSchema.parse(req.body);
    const id = `wl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    db.prepare(
      "INSERT INTO waitlist_leads (id, name, contact, locality, role_type, notes, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)"
    ).run(
      id,
      body.name.trim(),
      body.contact.trim(),
      body.locality.trim(),
      body.roleType,
      body.notes?.trim() ?? null,
      new Date().toISOString()
    );
    res.status(201).json({ id, ok: true });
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
