# PharmGo — Pharmacy POS & Inventory System

**Trusted Medicine, Delivered with Care.** Multi-pharmacy POS platform:
**Point of Sale**, **Code 128 barcode** labels & scanning, **prescription
verification**, **visual stock counting**, and **retail analytics** — built
with Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS v4, and
Prisma ORM on PostgreSQL.

Each pharmacy is fully isolated: it has its own medicines, stock, sales,
categories, managers (max 2), and dispensers (max 3). Administrators manage
every pharmacy from `/admin/management`.

## Quick start (pharmgo/)

Requirements: Node.js ≥ 22, npm ≥ 10, PostgreSQL ≥ 14 (Neon in production).

```powershell
cd pharmgo
npm install

# 1. Configure environment
#    Copy .env.example → .env and fill DATABASE_URL + JWT_SECRET

# 2. Apply the schema and additive guarantees (barcode sequence, RLS role)
npm run prisma:generate
npm run prisma:deploy          # prisma migrate deploy
npm run prisma:deploy:safe     # idempotent sequence/RLS guarantees

# 3. Seed demo pharmacy + staff + catalogue (idempotent)
npm run db:seed

# 4. Develop or run production
npm run dev        # http://localhost:3000
npm run build
npm run start
```

### Demo accounts (from `npm run db:seed`)

| Role                | Username     | Password        | Sign-in page                        |
| ------------------- | ------------ | --------------- | ----------------------------------- |
| Admin               | `admin`      | `admin@504`     | `/admin-admin/login`                |
| Pharmacy Manager    | `manager1`   | `Pharmgo!2026`  | Pharmacy picker → Stone Town        |
| Dispenser           | `dispenser1` | `Pharmgo!2026`  | Pharmacy picker → Stone Town        |

Passwords are hashed with PBKDF2-SHA256 (`pharmgo/lib/auth/password.ts`).
There is **no public registration** — administrators provision all staff
accounts from `/users`.

## Authentication & RBAC

- **JWT access tokens** (30 min) via `Authorization: Bearer`, plus a
  **rotating refresh token** in an `HttpOnly`, `SameSite=Lax` cookie with
  single-flight automatic refresh (`lib/api.ts`). Browser sessions expire
  absolutely after **3 hours**; installed-app (standalone PWA) sessions use
  a long sliding window renewed on every refresh.
- **Roles & portals:**
  - **Guest** — `/` is a pharmacy picker; each pharmacy links to its own
    `/login/<pharmacyId>` sign-in. Administrator login: `/admin-admin/login`.
  - `admin` — all pages under `/admin/*`; can enter and manage any pharmacy.
  - `manager` (Pharmacist-in-Charge) — `/manager/*`: inventory, stock,
    medicines, POS, prescriptions, reports.
  - `dispenser` (counter dispenser/cashier) — `/dispenser/*`: barcode POS,
    sales, medicines, categories, barcodes.
  - `viewer` — read-only exploration; cannot sign in.
- **Isolation, twice over:** app-layer pharmacy scoping
  (`lib/pharmacy-access.ts`) plus optional **Postgres Row-Level Security**
  (`lib/rls.ts`, enable with `ENABLE_RLS=true` after the RLS migration).
  Invalid/locked/role-changed tokens fail closed to zero rows.
- **Abuse controls:** per-IP rate limit (30 failures/10 min → 429), account
  lock after 10 failures (admin unblocks from `/users`), new-device alerts.
- **Subscriptions:** admins set a start/end/bonus-days window per pharmacy;
  managers/dispensers sign in only while active, are re-checked in the
  background, and are notified 3 days / 24 hours before access ends.

## How it works

- **POS checkout is online-only and idempotent:** the server re-prices from
  the database, deducts stock conditionally (no overselling), stamps the
  exact scanned unit labels sold, and records sale + stock movements
  atomically. Every sale path consumes per-piece labels with a batch number
  and future expiry date; expired or untracked stock is rejected. Quantity
  checkout consumes fellow unit labels FEFO, preferring the scanned batch.
  Retries with the same idempotency key replay the stored receipt instead
  of double-charging.
- **Prescription gate:** Rx medicines can be sold only against an
  **approved** prescription linked to them (manager approves from
  `/prescriptions`).
- **Barcodes:** every physical unit gets a compact 12-digit Code-128 label
  (database sequence from `900000000001`) with its batch number and expiry
  date. Pack labels are for printing and do not enter the POS. The medicine
  barcode studio shows only available, unexpired piece labels; scans and
  quantity-selected fellow pieces are hidden in the active cart, and sold
  labels disappear from the studio after checkout.
- **Stock integrity:** sales, barcode IN/OUT, counts, and
  damaged/lost/expired write-offs all write `StockMovement` + `AuditLog`
  rows in the same transaction. Stock never goes negative.
- **Notifications & push:** persisted per-user bell alerts (low/out-of-stock
  crossings, cancellations,
  write-offs, large discounts ≥20%, prescription decisions, subscription
  notices, sign-in security) mirrored to Web Push devices; daily digests
  run via Vercel Cron (00:05 Africa/Dar_es_Salaam) with sign-in sweeps as
  fallback. Alerts expire from the inbox after 72 hours.
- **PWA:** install from a pharmacy gateway link opens straight on that
  pharmacy's sign-in (per-pharmacy manifest); standalone onboarding,
  glass bottom nav, and iOS install guidance included.

## URL map

| Path | What |
| --- | --- |
| `/` | Pharmacy picker (guest) |
| `/login/<id>`, `/admin-admin/login` | Staff / administrator sign-in |
| `/admin/**` | Admin portal (dashboard, management, pharmacies, users, settings…) |
| `/manager/**`, `/dispenser/**` | Manager / dispenser portals |
| `/pos`, `/shopping-cart` | Catalogue POS + basket review |
| `/pos/camera`, `/pos/carts` (portal) | Barcode-terminal POS |
| `/sales`, `/sales/<id>`, `/receipt/<id>` | Sales, detail/cancel-restock, thermal receipts |
| `/medicines`, `/medicines/<id>`, `/categories` | Catalogue management |
| `/stock`, `/stock/movements` | Visual counting, adjustments, ledger |
| `/barcodes` | Label print studio (30×20 / 40×25 mm PDFs) |
| `/prescriptions` | Rx upload & pharmacist review queue |
| `/reports` | Z-Report & gross-profit analytics |
| `/users`, `/profile`, `/settings` | Staff admin, profile, diagnostics |
| `/api/**` | REST API (Bearer auth, `withRls` on protected routes) |

Canonical operational pages live at the root paths above; portal pages
under `/admin`, `/manager`, `/dispenser` re-export them into each role's
namespace.

## Scripts (`pharmgo/package.json`)

| Script | Purpose |
| --- | --- |
| `npm run dev` / `build` / `start` | Dev server / production build (`prisma generate` + additive schema + `next build`) |
| `npm run typecheck` / `lint` / `test` | `tsc --noEmit` / ESLint / Vitest |
| `npm run prisma:deploy` | Apply migrations |
| `npm run prisma:deploy:safe` | Idempotent sequence/RLS guarantees |
| `npm run db:seed` | Demo pharmacy, staff, catalogue |
| `npm run backup:db` / `restore:db` | pg_dump backup / restore |
| `npm run icons` | Regenerate PWA icons (green tile) |

## Layout

```
pharmgo/
├── app/                  # App Router: picker, logins, portals, canonical pages, api/**
├── components/           # ui kit, layout shell, auth, dashboard, pos, notifications, onboarding
├── hooks/                # useProducts, usePosCart, useMarketPosCart, useDashboard, …
├── lib/                  # db (RLS proxy), auth (jwt/roles/request), notifications,
│                         # pharmacy-access, subscription, timezone, dashboard, receipt…
├── services/             # auth, pharmacies, catalog, stock, sales,
│                         # prescriptions, barcodes, users, reports
├── prisma/               # schema.prisma + migrations (PostgreSQL, RLS policies)
├── scripts/              # seed, ensure-additive-schema, backup/restore, icons, vapid keys
└── tests/                # Vitest: rbac, isolation, session policy, subscription,
                          # timezone, rate-limit, barcodes, validation, pagination
```
