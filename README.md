# CartCircle

Hyperlocal community-ordering web app and marketing site for pooling small quick-commerce orders (Zepto, Blinkit, Swiggy Instamart) within 100 m – 500 m, meeting at a fair public pickup point, and splitting fees down to the rupee.

> **Configurable Brand:** Rename `BRAND_CONFIG.name` in `src/config/brand.ts` to rebrand the entire marketing site and app.

---

## Quick Start (Zero-Config Local Mode)

Docker/Postgres/Redis are **optional** for local development. When `DATABASE_URL` is not set, CartCircle automatically uses Node's built-in `node:sqlite` (`BEGIN IMMEDIATE` ACID transactions) and an in-process Socket.IO hub, and seeds realistic Indore data on startup.

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

Optional scripts:
- `npm test` — Run Vitest unit & concurrency tests (state machine, double-entry ledger, take-over race, pickup-point geometry, knapsack gap filler, fee split).
- `npm run typecheck` — Run `tsc --noEmit`.
- `npm run db:seed` — Explicitly initialize and seed `.cartcircle-local.db`.
- `npm run build && npm start` — Build and run production Next.js + Socket.IO server.

---

## Production Stack (PostgreSQL + PostGIS + Redis)

1. Copy `.env.example` to `.env` and uncomment `DATABASE_URL` and `REDIS_URL`.
2. Start PostGIS 16 and Redis 7:
   ```bash
   docker compose up -d
   ```
3. Schema & `ST_DWithin` PostGIS radius helpers live in `src/db/schema.ts`.

---

## Reviewer Walkthrough (Full End-to-End Flow)

Use the **Active Neighbour Switcher** dropdown in the top bar of `/app` (or sign up via `/app/onboarding` with demo OTP `4242`) to switch between seeded Indore users:

### Flow A: Complete Circle Lifecycle (`OPEN -> READY_CHECK -> ORDERED -> CONFIRMING -> CLOSED`)
1. Open `/app` as **Aarav (Vijay Nagar)** and click **Scheme 54 Evening Milk & Maggi** (`cir_vijay_zepto`, currently `Rs 98 / Rs 149`).
2. Add **Smart Gap Filler** (or any item >= Rs 51) — Aarav's wallet locks that exact amount, and the circle crosses Rs 149 into **`READY_CHECK`**.
3. Go to **Member Dashboard** and tap **Check in via GPS** (or **I'm here** fallback).
4. Switch user in the top bar to **Kabir (Vijay Nagar)** -> **Member Dashboard** -> tap **I'm here** (now 3/3 = 100% >= 80% ready!).
5. Switch user to **Priya (Vijay Nagar)** (the Host) -> **Host Dashboard** -> copy consolidated checklist -> tap **Place order on Zepto**.
6. In **Host Dashboard**, click **Attach sample Zepto bill** (or upload an image) and tap **Order received & run bill check** (executes clearly labelled `StubBillCheckProvider`).
7. Switch to **Aarav** and **Kabir** -> **Member Dashboard** -> tap **I got my items**. At >=80% confirmations, funds settle via the double-entry ledger, Priya receives the pooled total + feature-flagged Rs 10 host credit, and the circle moves to **`CLOSED`**. Check `/app/wallet` to inspect every balanced ledger entry.

### Flow B: Late Cancel & "Up for Grabs" Take-Over
1. Open **Saket Nagar Morning Curd & Eggs** (`/app/circles/cir_palasia_instamart`, already `ORDERED` with Kabir's dropped **Eggoz 6 pcs** worth `Rs 54` listed as **Up for grabs** on a 5-minute timer).
2. As **Aarav** (or **Priya**), click **Claim Rs 54** — the claim is serialized atomically (`status = 'open'`) so two concurrent claimants cannot both win, and Kabir's deducted Rs 54 is split among contributors.
3. Alternatively, in any `ORDERED` circle, visit **Member Dashboard**, click **Late cancel** on an item to observe the explicit warning showing only the real item cost is deducted (never the full wallet balance).

---

## Swappable Mock Providers & Legal Disclaimers
- **Auth (`src/providers/auth/index.ts`)**: `MockOtpProvider` (accepts OTP `4242`; ready for MSG91 / Firebase Auth).
- **Payments (`src/providers/payments/index.ts`)**: `SandboxUpiProvider` (Razorpay/Cashfree-style sandbox; production requires a licensed payment aggregator's escrow and RBI PPI legal review).
- **Maps (`src/providers/maps/index.ts`)**: `OsmLeafletProvider` (OpenStreetMap + Leaflet; swappable for Ola Maps / Google Maps).
- **Bill OCR (`src/providers/ocr/index.ts`)**: `StubBillCheckProvider` (clearly labelled OCR/LLM stub).

