# CartCircle

> Pool small quick-commerce baskets with neighbours within 100–500 m, split delivery fees proportionally, and meet at a fair public pickup spot.

CartCircle is a full-stack, mobile-first hyperlocal community-ordering web app (plus marketing site) built for Indian neighbourhoods and campus hostels (seeded with Indore localities: **Vijay Nagar**, **DAVV Campus**, **Palasia**, and **Bhawarkuan**).

Because Zepto, Blinkit, and Swiggy Instamart have no public cart APIs, CartCircle **never pretends to auto-fill or integrate with store carts**. Instead, CartCircle owns the pooled basket, wallet commitment, and settlement—and the volunteer host recreates the consolidated checklist inside the quick-commerce app.

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| **Frontend** | React 18, Vite 7, TypeScript, Tailwind CSS v4, React Router DOM v6 |
| **Backend API** | Node.js, Express 4 (exported for Vercel serverless & runnable locally / on Embarko via `tsx`) |
| **Database** | Dual-driver adapter ([api/db.ts](file:///c:/Users/harsh/CartCircle/api/db.ts)): **PostgreSQL** (`pg`) when `DATABASE_URL` is set, auto-falling back to **SQLite** (`node:sqlite`) locally / under `DATA_DIR` |
| **Auth** | Real 6-digit Email OTP via **Resend**, SHA-256 hashing + `crypto.timingSafeEqual`, 5-min TTL, max 5 attempts, 60s resend cooldown, signed `HttpOnly` JWT cookie (`cc_session`) |
| **AI / Vision** | **Google Gemini** (`@google/genai`, `gemini-3.1-flash-lite` Interactions API) for the live **CartCircle Assistant Chatbot** and **Gemini Vision Bill Screenshot Verification** |
| **Payments & Wallet** | **Stripe Test Mode** (`stripe`, `@stripe/react-stripe-js`) with webhook signature verification + built-in **Sandbox Card** fallback; transactional **double-entry ledger** |
| **Maps & Geo** | **OpenStreetMap + Leaflet** (swappable via [src/lib/maps.ts](file:///c:/Users/harsh/CartCircle/src/lib/maps.ts)), browser GPS geolocation, Haversine radius checks, geometric-median / minimax fair pickup point |
| **Icons & UI** | `lucide-react` (1.5px stroke), `Fraunces` + `DM Sans` typography (`tabular-nums`), warm deep-green / off-white / amber palette |
| **Validation & Tests** | `zod`, **Vitest** (16 unit + transactional tests), ESLint, TypeScript (`tsc --noEmit`) |

---

## How the Website Works

### 1. Circle Lifecycle (State Machine)

Enforced in one place: [shared/state-machine.ts](file:///c:/Users/harsh/CartCircle/shared/state-machine.ts).

```mermaid
flowchart LR
  OPEN -->|Total >= threshold| READY_CHECK["READY (READY_CHECK)"]
  READY_CHECK -->|Item removed below threshold| OPEN
  READY_CHECK -->|Host locks cart| LOCKED
  LOCKED -->|Host unlocks| READY_CHECK
  LOCKED -->|Host places order| ORDERED
  READY_CHECK -->|Host places order| ORDERED
  ORDERED -->|Bill uploaded & checked| DELIVERED
  DELIVERED --> CONFIRMING
  CONFIRMING -->|">= 80% confirm or 2h timer"| CLOSED
  OPEN -->|Closing time missed| EXPIRED
  READY_CHECK -->|30m past closing| EXPIRED
  OPEN -->|Host cancels| CANCELLED
  READY_CHECK -->|Host cancels| CANCELLED
  LOCKED -->|Host cancels| CANCELLED
  EXPIRED -->|Auto-refund| REFUNDED
  CANCELLED -->|Auto-refund| REFUNDED
```

### 2. Step-by-Step User Flow

1. **Onboarding (`/app/onboarding`)**:
   - Users sign in or register with a **6-digit Email OTP** sent via Resend.
   - New users provide their **first name**, set their home pin using **browser GPS or an interactive Leaflet map**, and accept the DPDP Act 2023 consent notice.
   - Private app routes are guarded by [ProtectedRoute.tsx](file:///c:/Users/harsh/CartCircle/src/components/auth/ProtectedRoute.tsx).
2. **Start a Circle (`/app/start`)**:
   - Creator becomes the **host** and picks a title, platform (`Zepto`, `Blinkit`, or `Instamart`), editable free-delivery threshold, radius (`100–500 m`), closing time (quick preset or custom clock time), and optional **women-safety mode** (guarded society/campus gates only).
3. **Discover Nearby Circles (`/app`)**:
   - Shows open circles as both a **list** and on a **Leaflet map**, defaulting to the user's saved location.
   - Exact coordinates and pickup landmarks are **hidden from non-members**.
   - **Server-side radius check:** `addItemToCircle` rejects any non-member outside the circle's radius (`403`).
4. **Live Basket & Custom Items (`/app/circles/:id`)**:
   - Refreshed every **3 seconds** via lightweight polling (`GET /api/circles/:id`).
   - Members add either **quick-pick catalog items** or **custom items** (name, pack size, quantity, price, and optional `http`/`https` product link).
   - Age-restricted items (alcohol, tobacco, vape, nicotine) are blocked on both catalog and custom items.
   - **Wallet lock:** Adding an item immediately locks its rupee cost in the member's double-entry ledger escrow account.
   - **Smart Gap Filler:** Suggests the cheapest useful add-on bundle (knapsack solver in [shared/knapsack.ts](file:///c:/Users/harsh/CartCircle/shared/knapsack.ts)) to cross the free-delivery threshold.
5. **Host Lock, Buy & Order Emails (`/app/circles/:id/host`)**:
   - When the basket hits the threshold, status becomes **`READY`**.
   - Host taps **Lock cart and buy** (`LOCKED`) so members cannot edit items. Host can also **Unlock cart** or **Cancel circle** (auto-refunding everyone) before ordering.
   - Shows one **consolidated checklist**, a **Copy list** button, and an **Open Zepto / Blinkit / Instamart** link (opens in a new tab).
   - Host enters the **delivery location** and clicks **I have placed the order**. This atomically sets `ORDERED` **exactly once** and emails **every member separately** via Resend with the delivery location, a Google Maps link, and only their own items. Failed emails are stored in `order_email_logs` with a **Retry failed** button.
   - Host can override the minimax **fair pickup point** with any public landmark (respecting women-safety gate filtering).
6. **Cancellation & 5-Minute Take-Over (`/app/circles/:id/member`)**:
   - **Before ordering:** Removing an item unlocks 100% of its locked balance and drops `READY → OPEN` if the basket falls below threshold.
   - **After ordering (`ORDERED`):** A late cancel deducts **only the real cost of that item** and lists it as **Up for grabs** for 5 minutes. The first neighbour to claim it wins (atomic transaction prevents double-claiming). If unclaimed, the host keeps it and is reimbursed.
7. **GPS Ready Check, Bill Check & Handover Settlement**:
   - Members check in via **live browser GPS** (within `80 m` geofence) or an indoor **I'm here** fallback.
   - After delivery, the host uploads a receipt photo. **Gemini Vision** ([api/providers/ocr.ts](file:///c:/Users/harsh/CartCircle/api/providers/ocr.ts)) compares the bill screenshot against the consolidated basket (falling back to a clearly labelled stub only if `GEMINI_API_KEY` is unset or a non-raster SVG is attached).
   - Members tap **I got my items**; funds release to the host (plus optional feature-flagged host stewardship credit) once **≥80% confirm** or after **2 hours** with zero open disputes.
8. **Expiry Rules**:
   - Unfilled `OPEN` circles expire at `closes_at` and auto-refund all members.
   - Unlocked `READY` circles expire **30 minutes after `closes_at`** and auto-refund all members.
9. **Double-Entry Wallet (`/app/wallet`)**:
   - Balances are always computed from balanced ledger postings (`SUM = 0`), never a single mutable balance column.
   - Every movement requires an **idempotency key**.
   - Supports **Stripe Test Mode** (`PaymentIntent` + raw-body webhook signature verification) and a **Card Details** sandbox top-up form (only masked last 4 digits are recorded).
10. **Disputes, Profile & Ops Admin (`/app/disputes`, `/app/profile`, `/admin`)**:
    - Item-level disputes block auto-confirm release until resolved.
    - Profile shows trust score, badges, women-safety default, and DPDP one-tap account deletion.
    - Admin ops queue lists circles, disputes, and safety/SOS reports.

---

## Folder Structure

```text
CartCircle/
├── api/
│   ├── db.ts                   # Dual Postgres / SQLite adapter, schema & Indore seed data
│   ├── dev.ts                  # Local Express dev server (port 3001, requires RESEND_API_KEY)
│   ├── index.ts                # Express app exported for Vercel serverless (/api/*)
│   ├── server.ts               # Production single-process server for Embarko (serves dist/ + /api/*)
│   ├── session.ts              # JWT cookie signing/verification & active user lookup
│   ├── db/seed.ts              # Standalone seed runner
│   ├── providers/
│   │   ├── ocr.ts              # Gemini Vision bill check (+ fallback stub)
│   │   └── payments.ts         # Payment provider interface
│   ├── routes/
│   │   ├── auth.ts             # Email OTP send/verify/logout + demo switcher + DPDP delete
│   │   └── payments.ts         # Stripe PaymentIntent, webhook, confirm-intent & wallet API
│   └── services/
│       ├── chatbot-service.ts  # Gemini 3.1 Flash Lite assistant with live circle/wallet context
│       ├── circle-service.ts   # All circle rules, transactions, emails & expiry sweep
│       ├── rate-limit.ts       # In-memory chat/bot rate limiter
│       └── wallet-service.ts   # Double-entry ledger posting & balance queries
├── shared/
│   ├── brand.ts                # Single brand config, platform URLs/thresholds & feature flags
│   ├── catalog.ts              # Seeded grocery items + restricted-item list
│   ├── fee-split.ts            # Proportional fee split & solo-vs-circle savings math
│   ├── knapsack.ts             # Smart Gap Filler bundle solver
│   ├── ledger.ts               # Pure double-entry posting builders
│   ├── pickup-point.ts         # Geometric-median / minimax fair pickup point & Indore landmarks
│   ├── state-machine.ts        # Circle status transition rules
│   └── types.ts                # Shared TypeScript interfaces
├── src/
│   ├── App.tsx                 # Route definitions + ProtectedRoute guards
│   ├── main.tsx                # React entrypoint
│   ├── components/
│   │   ├── app/                # AppShell, LeafletDiscoverMap, LocationPickerMap
│   │   ├── auth/               # ProtectedRoute
│   │   ├── marketing/          # Header, Footer, FAQ, SavingsCalculator, WaitlistForm
│   │   ├── product/            # AssistantChatbot, CircleWorkspaceHeader, FairPickupDiagram, HeroCirclePreview
│   │   └── ui/                 # Badge, Button, Card, CountdownTimer, Modal, ProgressBar, Skeleton, ToastRegion
│   ├── lib/maps.ts             # Swappable map provider config (OSM/Leaflet default)
│   └── pages/                  # Marketing pages + all authenticated app screens
├── tests/
│   ├── domain.test.ts          # Fee split, knapsack, pickup point, state machine & ledger tests
│   └── transactions.test.ts    # Radius, custom items, lock/order, expiry, late cancel & takeover race tests
├── docs/SPEC.md                # Short technical spec
├── embarko.json                # Embarko app config
└── vercel.json                 # Single-URL Vercel routing (Vite + /api/index.ts)
```

---

## Key API Routes

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `GET` | `/api/health` | Runtime and DB driver health check |
| `GET` | `/api/auth` | Current user, demo users, auth provider info |
| `POST` | `/api/auth/send-otp` | Send 6-digit OTP via Resend (60s cooldown) |
| `POST` | `/api/auth/verify-otp` | Verify OTP (max 5 attempts, 5m TTL), create profile, set JWT cookie |
| `POST` | `/api/auth/logout` | Clear auth cookies |
| `GET / POST` | `/api/circles` | Discover nearby circles / start a new circle |
| `GET` | `/api/circles/:id` | Circle detail (location masked for non-members) |
| `POST` | `/api/circles/:id/items` | Add catalog or custom item (server-side radius check + wallet lock) |
| `POST` | `/api/circles/:id/cancel` | Cancel item (free pre-order unlock; post-order real cost + 5m takeover) |
| `POST` | `/api/circles/:id/takeover` | Atomically claim an `up_for_grabs` item |
| `POST` | `/api/circles/:id/checkin` | Live GPS geofence check-in or manual fallback |
| `PATCH` | `/api/circles/:id/pickup` | Host overrides pickup point to a public landmark |
| `POST` | `/api/circles/:id/lock` | Host locks cart (`READY_CHECK → LOCKED`) |
| `POST` | `/api/circles/:id/unlock` | Host unlocks cart (`LOCKED → READY_CHECK`) |
| `POST` | `/api/circles/:id/cancel-circle` | Host cancels before ordering and auto-refunds everyone |
| `POST` | `/api/circles/:id/order` | Host marks `ORDERED` once and emails every member separately |
| `POST` | `/api/circles/:id/retry-emails` | Host retries failed member order emails |
| `POST` | `/api/circles/:id/deliver` | Host uploads bill photo → Gemini Vision check → `CONFIRMING` |
| `POST` | `/api/circles/:id/confirm` | Member confirms handover (settles at ≥80%) |
| `POST` | `/api/circles/:id/messages` | Rate-limited circle chat (members only) |
| `GET / POST` | `/api/wallet` | Available balance, locked escrow, double-entry ledger |
| `POST` | `/api/payments/create-intent` | Stripe `PaymentIntent` (INR) or sandbox intent |
| `POST` | `/api/payments/confirm-intent` | Record verified payment credit idempotently |
| `POST` | `/api/payments/webhook` | Raw-body Stripe webhook verification |
| `POST` | `/api/chatbot` | Gemini assistant chatbot |
| `GET / POST` | `/api/disputes` | Raise or resolve item-level disputes |
| `POST` | `/api/safety` | Log safety reports or SOS alerts |
| `GET` | `/api/admin` | Ops view of circles, disputes & safety alerts |

---

## Environment Variables

Copy [.env.example](file:///c:/Users/harsh/CartCircle/.env.example) to `.env` and fill in your values (never commit `.env`):

| Variable | Required? | Purpose |
| --- | --- | --- |
| `RESEND_API_KEY` | **Yes** (dev startup) | Sends 6-digit OTP and per-member order confirmation emails |
| `RESEND_FROM_EMAIL` | Optional | Sender address (defaults to `onboarding@resend.dev`) |
| `GEMINI_API_KEY` | For AI features | Powers the assistant chatbot and Gemini Vision bill check |
| `JWT_SECRET` | Recommended in prod | Secret for signing `HttpOnly` auth cookies |
| `DATABASE_URL` | Optional | PostgreSQL connection string (uses local SQLite if unset) |
| `LOCAL_DB_PATH` | Optional | Custom local SQLite file path |
| `DATA_DIR` | Optional | Set automatically by Embarko for persistent SQLite |
| `STRIPE_SECRET_KEY` | Optional | Enables real Stripe Test Mode `PaymentIntent`s |
| `STRIPE_WEBHOOK_SECRET` | Optional | Verifies `stripe-signature` on `/api/payments/webhook` |
| `VITE_STRIPE_PUBLISHABLE_KEY` | Optional | Enables live Stripe `<CardElement />` in Wallet |
| `HOST_REWARDS_ENABLED` | Optional | Feature flag for host stewardship credits (`true`/`false`) |
| `HOST_REWARD_CREDITS_PAISE` | Optional | Host credit amount in paise (default `1000` = Rs 10) |

> **Resend note:** With `from: onboarding@resend.dev`, Resend only delivers to your own verified Resend account email. Verify a custom domain in Resend to deliver to other users' inboxes.

---

## Local Development

```bash
# 1. Install dependencies
npm install

# 2. Create .env from template and add RESEND_API_KEY (and GEMINI_API_KEY)
cp .env.example .env

# 3. Start both Vite frontend (5173) and Express API (3001), reachable on local Wi-Fi
npm run dev
```

Useful scripts:

```bash
npm run typecheck   # TypeScript check (tsc --noEmit)
npm run lint        # ESLint
npm test            # Vitest suite (16 unit + transaction tests)
npm run build       # Production Vite bundle -> dist/
npm start           # Serve dist/ + /api/* on PORT (used on Embarko)
```

---

## Deployment

### Embarko (single process, Node + SQLite)
- Uses [api/server.ts](file:///c:/Users/harsh/CartCircle/api/server.ts) (`npm run build && npm start`) and [embarko.json](file:///c:/Users/harsh/CartCircle/embarko.json).
- SQLite is stored persistently under `DATA_DIR`.
- Remember to add `RESEND_API_KEY`, `GEMINI_API_KEY`, and `JWT_SECRET` in Embarko's **App setup** tab.

### Vercel (single URL, Vite + Serverless Function)
- Configured in [vercel.json](file:///c:/Users/harsh/CartCircle/vercel.json) with `"framework": "vite"`: `/api/(.*)` routes to `/api/index.ts` and everything else falls back to `/index.html`.
- If a pre-existing Vercel project fails with *"No Next.js version detected"*, set **Framework Preset → Vite** in Vercel Project Settings and deploy the latest commit.
- Set `DATABASE_URL` (Supabase/Neon) for persistent storage on Vercel.

---

## Security, Privacy & Compliance

- **First-name-only profiles**; exact coordinates, pickup landmark, and chat messages are masked for non-members.
- **Women-safety mode** restricts pickup snapping and host overrides to guarded society/campus gates.
- **SOS & Report** buttons log alerts directly to the Ops queue; chat is rate-limited.
- **DPDP Act 2023 alignment:** explicit consent at onboarding and one-tap account deletion from Profile.
- **Financial notice:** Wallet flows run in sandbox/test mode. Production launches holding user funds require a licensed payment aggregator's escrow/nodal setup and legal review of RBI Prepaid Payment Instrument (PPI) regulations.
