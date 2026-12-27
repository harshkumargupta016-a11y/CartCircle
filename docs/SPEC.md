# CartCircle Spec

Short specification for the CartCircle single-repo Vite (React 18) + Express + SQLite/PostgreSQL app.

## 1. Pages

**Marketing**
- `/` — Home (live interactive basket preview, rupee fee breakdown, 5-step flow, savings calculator, FAQ)
- `/how-it-works` — Lifecycle, state rules, pre- vs post-order cancellation math
- `/safety` — Approximate locations, women-safety mode, DPDP Act 2023, escrow notice
- `/societies` — B2B landing page for RWAs, gated societies, and hostels
- `/about` — Story, Indore pilot corridors, waitlist form
- `/privacy` & `/terms` — DPDP privacy policy and terms of service
- `*` — 404 page

**App**
- `/app/onboarding` — Email OTP signup/login (Resend + mock `4242` fallback), resend cooldown, DPDP consent
- `/app` — Discover (OpenStreetMap/Leaflet + 100–500 m radius slider + live polling)
- `/app/start` — Start a circle (platform, threshold, window, radius, women-safety mode)
- `/app/circles/:id` — Circle room (live basket via 2.5s polling, Smart Gap Filler, catalog picker with restricted blocks, fair pickup diagram, chat, Up for Grabs)
- `/app/circles/:id/member` — Member dashboard (locked share, rupee savings, GPS/manual arrival check-in after lock/order, cancel rules, handover confirmation)
- `/app/circles/:id/host` — Host dashboard (consolidated checklist, copy list, open store link, lock cart & buy, delivery location & order email log, who-has-arrived tracker, bill upload + Gemini Vision check, Order received)
- `/app/wallet` — Stripe Test Mode top-up (+ sandbox fallback), available vs locked balance, double-entry ledger table
- `/app/disputes` — Item-level disputes with photo evidence
- `/app/profile` — Trust score, badges, women-safety toggle, DPDP export/delete
- `/admin` — Ops console (circles monitor, disputes queue, strike flags)

## 2. Database Tables (`api/db.ts`)

Uses PostgreSQL when `DATABASE_URL` is set; auto-falls back to SQLite (`.cartcircle-local.db` locally, `/tmp/.cartcircle-local.db` on Vercel) created and seeded on first run.

- `users` — `id`, `email`, `phone_hash`, `first_name`, `locality`, `lat`, `lng`, `trust_score`, `strikes`, badges, `women_safety_only`, `dpdp_consented_at`, `deleted_at`
- `email_otps` — `id`, `email`, `otp_hash` (SHA-256), `attempts`, `expires_at` (5 min), `consumed_at`
- `circles` — `id`, `host_id`, `title`, `locality`, `platform`, `threshold_paise`, fees, `status`, `radius_meters`, center & pickup coords, `pickup_landmark`, `women_safety_only`, `closes_at`, `ordered_at`, `delivered_at`, `auto_confirm_at`, `bill_image_url`, `bill_check_json`
- `circle_members` — `id`, `circle_id`, `user_id`, `role`, `member_lat`, `member_lng`, `checked_in_at`, `check_in_method`, `confirmed_handover_at`, `status`
- `basket_items` — `id`, `circle_id`, `member_id`, `catalog_item_id`, `name`, `pack_size`, `qty`, `unit_price_paise`, `status`
- `takeover_offers` — `id`, `basket_item_id`, `circle_id`, `original_member_id`, `claimed_by_member_id`, `real_cost_paise`, `expires_at`, `status`
- `ledger_accounts` — `id`, `user_id`, `account_type` (`available` | `locked` | system), `currency`
- `ledger_transactions` — `id`, `idempotency_key` (unique), `circle_id`, `tx_type`, `note`, `created_at`
- `ledger_entries` — `id`, `transaction_id`, `account_id`, `amount_paise` (every transaction sums to `0`)
- `disputes`, `circle_messages`, `safety_reports`, `waitlist_leads`

## 3. API Routes (`/api/index.ts`)

- `GET /api/health` — runtime & active DB driver
- `GET /api/auth` — active user, demo users, auth provider mode
- `POST /api/auth/send-otp` — generate 6-digit OTP, store SHA-256 hash, send via Resend (or `4242` in mock mode)
- `POST /api/auth/verify-otp` — verify OTP (5 min TTL, max 5 attempts), issue `HttpOnly` JWT cookie
- `POST /api/auth` — `switch_user`, `update_safety`, `delete_account`
- `GET /api/circles`, `POST /api/circles`, `GET /api/circles/:id`
- `POST /api/circles/:id/items` — validate non-restricted item, lock wallet, recompute pickup point
- `POST /api/circles/:id/cancel` — pre-order free unlock vs post-order real-cost + 5-min Up for Grabs
- `POST /api/circles/:id/takeover` — atomic claim (`WHERE id = $2 AND status = 'open'`)
- `POST /api/circles/:id/checkin` — GPS (80 m) or manual fallback arrival check-in (allowed in `LOCKED`, `ORDERED`, `DELIVERED`, `CONFIRMING`)
- `POST /api/circles/:id/order` — host places order from `LOCKED` only (no check-in gate); emails every member separately
- `POST /api/circles/:id/deliver` — bill upload + stubbed OCR check -> start 2h confirmation window
- `POST /api/circles/:id/confirm` — member confirmation (>=80% or 2h elapsed with 0 open disputes settles ledger)
- `POST /api/circles/:id/messages` — rate-limited circle chat
- `GET /api/wallet`, `POST /api/wallet` — balance, ledger rows, sandbox UPI top-up
- `POST /api/payments/create-intent`, `POST /api/payments/confirm-intent`, `POST /api/payments/webhook` (raw body signature verification)
- `GET /api/disputes`, `POST /api/disputes`
- `GET /api/safety`, `POST /api/safety`
- `POST /api/waitlist`
- `POST /api/chatbot` — Gemini assistant (`gemini-3.1-flash-lite`)

## 4. Circle States

Target lifecycle states:

```text
OPEN -> READY -> LOCKED -> ORDERED -> DELIVERED -> CLOSED
   \-> EXPIRED (threshold missed -> auto-refund)
```

- `OPEN` — members add items and lock wallet share while timer runs.
- `READY` — free-delivery threshold met; host can lock the cart and proceed to order.
- `LOCKED` — basket frozen for the host to copy the checklist, open the store app, and place the order.
- `ORDERED` — host has placed the order and emailed members to head to the pickup point and check in on arrival; late cancels deduct real item cost and list as Up for Grabs (5 min).
- `DELIVERED` — host uploaded the bill screenshot and marked order received; 2-hour handover confirmation window active.
- `CLOSED` — `>=80%` confirmed (or 2h elapsed with 0 open disputes); ledger settled to host.
- `EXPIRED` — timer ended before reaching threshold; all locked funds auto-refunded.

*(Implementation note: the current `shared/state-machine.ts` uses `READY_CHECK` for `READY`, `CONFIRMING` for post-delivery confirmation, and transitions `EXPIRED -> REFUNDED`.)*
