import { Router, type NextFunction, type Request, type Response } from "express";
import Stripe from "stripe";
import { z } from "zod";
import { buildTopupPostings } from "../../shared/ledger";
import { getActiveUser, getSeededDb } from "../session";
import {
  getUserWalletSummary,
  postLedgerEntriesTx,
  topupWalletSandbox,
} from "../services/wallet-service";

function getStripeClient(): Stripe | null {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) return null;
  return new Stripe(key);
}

type AsyncHandler = (req: Request, res: Response, next: NextFunction) => Promise<void>;
const asyncRoute =
  (fn: AsyncHandler) =>
  (req: Request, res: Response, next: NextFunction): void => {
    fn(req, res, next).catch(next);
  };

const CreateIntentSchema = z.object({
  amountPaise: z.number().int().min(5000, "Minimum Stripe INR top-up is Rs 50 (5000 paise).").max(500000),
  idempotencyKey: z.string().min(4),
});

const ConfirmIntentSchema = z.object({
  paymentIntentId: z.string().min(4),
  amountPaise: z.number().int().min(1000).max(500000).optional(),
  methodLabel: z.string().max(60).optional(),
});

/**
 * Raw-body Stripe webhook handler — mount BEFORE `express.json()` on `/api/payments/webhook`.
 * Enforces `stripe-signature` verification and idempotent crediting per `event.id` / `paymentIntent.id`.
 */
export const stripeWebhookHandler = asyncRoute(async (req, res) => {
  const stripe = getStripeClient();
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;

  if (!stripe || !webhookSecret) {
    res.status(400).json({ error: "Stripe webhook secret is not configured." });
    return;
  }

  const signature = req.headers["stripe-signature"];
  if (typeof signature !== "string") {
    res.status(400).json({ error: "Missing stripe-signature header." });
    return;
  }

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(req.body as Buffer, signature, webhookSecret);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Invalid webhook signature";
    res.status(400).json({ error: `Webhook signature verification failed: ${msg}` });
    return;
  }

  if (event.type === "payment_intent.succeeded") {
    const pi = event.data.object as Stripe.PaymentIntent;
    const userId = pi.metadata?.userId;
    const amountPaise = Number(pi.amount_received || pi.amount || 0);

    if (userId && amountPaise > 0) {
      const db = await getSeededDb();
      const idempotencyKey = `stripe_evt:${event.id}`;
      // Also guard per PaymentIntent so client confirm + webhook never double-credit
      const existingPi = await db.queryOne<{ id: string }>(
        "SELECT id FROM ledger_transactions WHERE idempotency_key = $1 OR idempotency_key = $2",
        [idempotencyKey, `stripe_pi:${pi.id}`]
      );

      if (!existingPi) {
        await db.transaction(async (tx) => {
          await postLedgerEntriesTx(tx, {
            idempotencyKey,
            txType: "topup",
            note: `Stripe Test top-up (${pi.id})`,
            postings: buildTopupPostings(userId, amountPaise),
            enforceUserNonNegative: false,
          });
        });
      }
    }
  }

  res.json({ received: true, eventId: event.id });
});

export const paymentsRouter = Router();

paymentsRouter.post(
  "/create-intent",
  asyncRoute(async (req, res) => {
    const db = await getSeededDb();
    const user = await getActiveUser(db, req);
    if (!user) {
      res.status(401).json({ error: "Sign in required." });
      return;
    }

    const body = CreateIntentSchema.parse(req.body);
    const stripe = getStripeClient();

    if (stripe) {
      const intent = await stripe.paymentIntents.create(
        {
          amount: body.amountPaise,
          currency: "inr",
          automatic_payment_methods: { enabled: true },
          metadata: {
            userId: user.id,
            idempotencyKey: body.idempotencyKey,
          },
          description: `CartCircle Wallet Top-up (${user.firstName})`,
        },
        { idempotencyKey: body.idempotencyKey }
      );

      res.json({
        mode: "stripe",
        clientSecret: intent.client_secret,
        paymentIntentId: intent.id,
        amountPaise: intent.amount,
        currency: "inr",
      });
      return;
    }

    // Mock sandbox intent when STRIPE_SECRET_KEY is unset
    const mockId = `pi_sbx_${body.idempotencyKey.replace(/[^a-zA-Z0-9]/g, "").slice(0, 14)}`;
    res.json({
      mode: "sandbox",
      clientSecret: `${mockId}_secret_sandbox`,
      paymentIntentId: mockId,
      amountPaise: body.amountPaise,
      currency: "inr",
      status: "requires_confirmation",
    });
  })
);

paymentsRouter.post(
  "/confirm-intent",
  asyncRoute(async (req, res) => {
    const db = await getSeededDb();
    const user = await getActiveUser(db, req);
    if (!user) {
      res.status(401).json({ error: "Sign in required." });
      return;
    }

    const body = ConfirmIntentSchema.parse(req.body);
    const stripe = getStripeClient();

    if (stripe && !body.paymentIntentId.startsWith("pi_sbx_")) {
      const pi = await stripe.paymentIntents.retrieve(body.paymentIntentId);
      if (pi.status !== "succeeded") {
        res.status(400).json({ error: `Stripe PaymentIntent status is ${pi.status}, not succeeded.` });
        return;
      }
      if (pi.metadata?.userId && pi.metadata.userId !== user.id) {
        res.status(403).json({ error: "PaymentIntent does not belong to active user." });
        return;
      }
      const amountPaise = Number(pi.amount_received || pi.amount);
      const txResult = await db.transaction(async (tx) =>
        postLedgerEntriesTx(tx, {
          idempotencyKey: `stripe_pi:${pi.id}`,
          txType: "topup",
          note: `Stripe Test Card top-up (${pi.id})`,
          postings: buildTopupPostings(user.id, amountPaise),
          enforceUserNonNegative: false,
        })
      );

      res.json({
        ok: true,
        ...txResult,
        wallet: await getUserWalletSummary(db, user.id),
      });
      return;
    }

    // Sandbox confirmation path
    const amountPaise = body.amountPaise ?? 15000;
    const txResult = await db.transaction(async (tx) =>
      postLedgerEntriesTx(tx, {
        idempotencyKey: `stripe_pi:${body.paymentIntentId}`,
        txType: "topup",
        note: `Sandbox Top-up (${body.methodLabel ?? "Test Card 4242"})`,
        postings: buildTopupPostings(user.id, amountPaise),
        enforceUserNonNegative: false,
      })
    );

    res.json({
      ok: true,
      ...txResult,
      wallet: await getUserWalletSummary(db, user.id),
    });
  })
);

export const walletRouter = Router();

walletRouter.get(
  "/",
  asyncRoute(async (req, res) => {
    const db = await getSeededDb();
    const user = await getActiveUser(db, req);
    if (!user) {
      res.status(401).json({ error: "Sign in required." });
      return;
    }
    const wallet = await getUserWalletSummary(db, user.id);
    res.json({
      wallet,
      stripeEnabled: Boolean(process.env.STRIPE_SECRET_KEY),
    });
  })
);

const SandboxUpiTopupSchema = z.object({
  amountPaise: z.number().int().min(1000).max(500000),
  upiHandle: z.string().min(4).max(60),
  idempotencyKey: z.string().min(4),
});

walletRouter.post(
  "/",
  asyncRoute(async (req, res) => {
    const db = await getSeededDb();
    const user = await getActiveUser(db, req);
    if (!user) {
      res.status(401).json({ error: "Sign in required." });
      return;
    }
    const body = SandboxUpiTopupSchema.parse(req.body);
    const result = await topupWalletSandbox(db, {
      userId: user.id,
      amountPaise: body.amountPaise,
      upiHandle: body.upiHandle,
      idempotencyKey: body.idempotencyKey,
    });
    res.json(result);
  })
);
