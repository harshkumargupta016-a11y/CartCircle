# CartCircle

Hyperlocal community-ordering web app and marketing site built as a single-repo **React 18 (Vite) + Express.js** full-stack application that deploys on **one Vercel URL** (same-origin SPA + serverless API).

> **Configurable Brand:** Rename `BRAND_CONFIG.name` in `shared/brand.ts` to rebrand the entire marketing site and app.

---

## Architecture

- **`/src`** — React 18 + Vite + Tailwind CSS + React Router DOM SPA frontend (marketing pages, Discover map/list, Start Circle, Circle Room with 2.5s polling, Host/Member Dashboards, Wallet, Disputes, Profile, Admin Ops).
- **`/api`** — Express.js backend (`api/index.ts` exported as default handler for Vercel serverless, plus `api/dev.ts` on port `3001` for local development).
- **`/shared`** — Shared TypeScript domain logic & types (`state-machine.ts`, `ledger.ts`, `fee-split.ts`, `knapsack.ts`, `pickup-point.ts`, `brand.ts`, `catalog.ts`, `types.ts`).
- **`vercel.json`** — Routes `/api/(.*)` to `/api/index.ts` and rewrites all non-API routes to `/index.html`.

---

## Quick Start (Zero-Config Local Mode)

```bash
npm install
npm run dev
```

`npm run dev` runs Vite (`http://localhost:5173`, proxying `/api/*` to `http://localhost:3001`) and Express (`http://localhost:3001`) concurrently.

Optional scripts:
- `npm run build` — Build the production Vite SPA bundle into `dist/`.
- `npm test` — Run Vitest unit & concurrency tests (state machine, double-entry ledger, take-over race, pickup-point geometry, knapsack gap filler, fee split).
- `npm run typecheck` — Run `tsc --noEmit`.
- `npm run lint` — Run ESLint across `src`, `api`, `shared`, and `tests`.
- `npm run db:seed` — Explicitly initialize and seed `.cartcircle-local.db`.

---

## Vercel Single-URL Deployment

1. Push repository to GitHub and import into Vercel.
2. Vercel reads `vercel.json`:
   - Static frontend builds via `npm run build` (`dist/`).
   - Express backend runs at `/api/*` via `/api/index.ts` (`export default app`).
   - On Vercel, `api/db/local-db.ts` automatically falls back to `/tmp/.cartcircle-local.db` when `DATABASE_URL` is unset (for persistent multi-instance production, connect PostgreSQL + PostGIS via `DATABASE_URL` and `docker-compose.yml` / `api/db/schema.ts`).

---

## Reviewer Walkthrough

Use the **Active Neighbour Switcher** dropdown in the top bar of `/app` (or sign up via `/app/onboarding` with demo OTP `4242`) to switch between seeded Indore users (`Aarav`, `Priya`, `Kabir`, `Rohan`, `Neha`, `Ananya`). Live circle rooms poll `GET /api/circles/:id` every 2.5 seconds.
