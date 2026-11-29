# Club Manager — Pool, Snooker & Games Club POS

A production-ready management, POS and billing system for a multi-game club (pool, snooker, air hockey, foosball, table tennis and anything added later). It is a **single Next.js 15 application** (App Router, TypeScript, Tailwind, shadcn-style UI) backed by **Supabase** (PostgreSQL, Auth, Realtime, Storage). It deploys to Vercel as one app, with no separate backend server.

```
Browser / tablet / phone
        │
        ▼
Next.js (React UI) ──► Route Handlers in app/api/* (auth, Zod validation, permissions)
                              │
                              ▼  service modules in services/*  (service-role, server only)
                     Supabase PostgreSQL ── transactional PL/pgSQL functions, RLS, constraints
                     Supabase Auth · Realtime · Storage
```

| Live floor | Payment screen (UPI QR) | Thermal receipt |
|---|---|---|
| ![](docs/screenshots/03-floor-live.png) | ![](docs/screenshots/05-payment-screen.png) | ![](docs/screenshots/08-receipt-80.png) |

---

## Completed features

**Equipment & sessions (one universal engine)**
- Equipment board grouped by game category, with live timer, server-checked estimate, F&B total, customer and rate on each card. Updates via Supabase Realtime, with polling and on-focus refetch as fallback.
- Equipment statuses: Available, Occupied, Payment Pending, Reserved, Maintenance, Disabled. Managers can change status from the card menu.
- Start game with an existing customer (search by name or mobile), a new customer, or a walk-in. The start time is set by the database (`now()`), and the equipment's pricing is **snapshotted** so later rate changes don't affect a running game.
- A session can't be started twice on the same equipment. Two safeguards: a row lock in `start_session`, and a partial unique index `gaming_sessions_one_active_per_equipment`.
- Per-round equipment gets a +/- game counter. Managers can cancel a session started by mistake.
- End session: the server records the end timestamp. The billing engine prices the game from DB timestamps, the F&B total is checked against stored order items, and the invoice is created atomically. The equipment then moves to Payment Pending, or straight to Available if the owner chose "free equipment when bill is generated".

**Billing engine** (`lib/billing/engine.ts`, pure and unit tested)
- Pricing models: hourly, per-minute, fixed time package (e.g. ₹100 per 15 min), per-round/per-game, and custom (base price for N minutes, then an hourly overtime rate).
- Per-equipment settings: minimum duration, billing increment (1 = exact per-minute prorating, or 5/10/15/30/60), rounding up/down/nearest, and grace minutes.
- Discounts (percent or amount, with a staff cap from settings), tax (e.g. GST) on the discounted amount, optional rounding to the nearest rupee. All arithmetic is done in integer paise.
- Gapless invoice numbers (`INV-000001`, with a configurable prefix).

**QR payments & verification**
- Customer-facing payment screen showing logo, itemised bill, totals, a **dynamic UPI QR** (`upi://pay?pa=…&pn=…&am=<balance>&cu=INR&tn=…&tr=…`, RFC 3986 encoded), a UPI-intent link, payment instructions and a live status. There is also a full-screen "customer display" mode.
- A public, read-only bill page `/payment/<token>` (144-bit unguessable token) that customers can open on their own phone.
- **A QR never marks anything paid.** Only two paths record a payment:
  1. **Verified gateway webhook:** `POST /api/payments/webhook/razorpay` checks the HMAC-SHA256 signature and is de-duplicated by `gateway_payment_id`.
  2. **Manual confirmation by authorised staff**, with a required UTR reference. Staff can do this only if the owner enables it.
- Cash, UPI, card and customer credit (udhaar). Partial payments, and atomic split payments (e.g. ₹200 cash + ₹300 UPI + ₹100 credit in one transaction). Idempotency keys stop double-taps from double-charging.
- Payments are **append-only**: corrections are made with reversal records, and a payment can't be reversed twice. Invoices can be cancelled only when no money is applied.
- Invoice statuses: Draft, Pending, Partially Paid, Paid, Credit, Cancelled.

**Customers & udhaar ledger**
- Customer profile: games played, total billed, total paid, F&B spend, outstanding balance, and tabs for ledger, invoices, games, payments and F&B.
- Append-only ledger. Each entry has a debit or credit and a running `balance_after`; balances are always derived from the transactions (`customer_balances` view).
- Full and partial repayments (cash, UPI or card; repayments can't exceed dues). Owner and manager can make adjustment entries with a mandatory reason. A dues page lists balances with search.

**F&B POS & inventory**
- Products with category, price, optional cost price, SKU, stock, low-stock threshold and active flag. Product categories are editable.
- Sell to a **running session**, which goes on its consolidated bill, or as a **counter sale** (optionally linked to a customer so it can go on credit). Change quantities or remove items before billing.
- Stock decrements in the same transaction as the sale. Negative stock is blocked unless the owner enables it. An immutable `inventory_movements` log records every sale, return, restock and adjustment.

**Payment QR choice**: Settings → Payments → "QR shown to customers": either the automatic per-bill UPI QR (exact amount pre-filled, needs your UPI ID) or your own uploaded QR image (e.g. your PhonePe/GPay business QR; customers type the amount). Both appear on the bill screen after a session ends, in customer display mode, and on the customer's phone link.

**Branding & photos**: club logo (Settings → Club) on the sidebar, payment screens, thermal receipts and PDF invoices (PNG/JPEG); product photos (Products → edit → Upload photo, stored in the `product-images` bucket) on the POS tiles; app icon in `app/icon.svg`.

**Receipts**: thermal layouts for 58 mm and 80 mm with dedicated print CSS and no dashboard chrome, reprint at any time, and A4 PDF download (`pdf-lib`).

**Reports** (date range, grouped daily, weekly or monthly; CSV export)
- Billed revenue vs **collected** money. Credit is never counted as collected.
- Revenue by game category (Pool, Snooker, Air Hockey, Foosball, Table Tennis and any new category) and F&B, with discounts split proportionally. Revenue per equipment.
- Cash, UPI and card collections, credit issued, repayments and outstanding balances.
- Equipment utilisation (minutes played ÷ days × operating hours), sessions and average duration per game, most popular game, a duration histogram, customer visit frequency, top customers and average bill value.

**Dashboard**: billed and collected today, cash/UPI/card, credit given, outstanding dues, F&B, revenue by game, equipment counts by status, customers today (returning and new), current sessions, recent bills, recent payments and recent udhaar activity.

**Staff & security**
- Supabase email/password auth, logout, password reset (email link → `/auth/callback` → `/reset-password`), and protected routes via middleware.
- Roles are **owner**, **manager** and **staff**. Permissions are enforced in **every route handler** (`lib/auth/permissions.ts`); the UI uses the same matrix only to hide controls.
- The owner creates staff logins and can assign roles, disable access (which also signs the user out) and view each person's activity. A user can't disable or demote themselves, and the last owner can't be removed.
- Audit log (append-only), rate limiting on login, payments and the webhook, security headers, and CSV formula-injection protection.

**Settings**: club profile (logo upload to Storage, address, phone, GSTIN, currency, timezone, operating hours), equipment and rates (with a live price preview), game categories, tax, discounts, rounding, invoice prefix, equipment-release workflow, negative stock, UPI ID and merchant name, enabled payment methods, gateway, and receipt header, footer and paper size.

**Reservations**: book equipment ahead of time. Overlapping bookings are rejected by a database exclusion constraint. Bookings can be cancelled or marked no-show.

---

## Database schema

Migrations are in `supabase/migrations/` (six files, applied in order); seed data is in `supabase/seed.sql`.

| Table | Purpose |
|---|---|
| `profiles` | 1:1 with `auth.users`; `role` (owner/manager/staff), `is_active`. New sign-ups are inactive staff and can't self-elevate. |
| `club_settings` | Single row (`id = 1`): club, billing, payment, receipt settings and the invoice counter. |
| `game_categories` | Pool, Snooker, Air Hockey, Foosball, Table Tennis, plus any added later. |
| `gaming_equipment` | Name, category, type, `pricing_model`, `hourly_rate`, `per_session_rate`, `minimum_duration`, `billing_increment`, `rounding_policy`, `rate_configuration` JSONB, status, active. |
| `gaming_sessions` | References `gaming_equipment.id`; server timestamps, `pricing_snapshot`, rounds, billed figures. Unique index: one running session per equipment. |
| `customers` | Name, unique mobile, notes (trigram indexes for search). |
| `product_categories`, `products` | F&B catalogue and stock. |
| `orders`, `order_items` | Session or counter orders; line totals are generated columns. |
| `inventory_movements` | Immutable stock log. |
| `invoices`, `invoice_items` | Consolidated bills. CHECK constraints enforce `subtotal = gaming + fnb`, `total = subtotal − discount + tax + rounding`, `balance_due = total − paid − credited`. Invoices can't be deleted. |
| `payments` | Immutable; kinds `invoice_payment`, `repayment`, `reversal`; unique `idempotency_key`, `gateway_payment_id`, `reverses_payment_id`. |
| `customer_ledger` | Immutable udhaar ledger with running balance; `customer_balances` view. |
| `reservations` | Exclusion constraint prevents overlapping bookings. |
| `audit_logs` | Immutable audit trail. |

The spec's `gaming_tables` is implemented as the more general `gaming_equipment`.

**Transactional functions** (PL/pgSQL, executable **only** by `service_role`): `start_session`, `end_session`, `cancel_session`, `create_session_invoice`, `create_standalone_order`, `add_order_item`, `set_order_item_quantity`, `close_order`, `cancel_order`, `create_order_invoice`, `record_payment`, `record_split_payment`, `record_repayment`, `reverse_payment`, `ledger_adjustment`, `cancel_invoice`, `set_equipment_status`, `adjust_stock`.

**RLS**: enabled on every table. Active staff can **read** operational data, which is what Realtime needs. Owners and managers see all profiles, and only the owner reads the audit log. There are **no browser write policies**: every write goes through a route handler.

---

## API endpoints

Every endpoint returns `{ "success": true, "data": … }` or `{ "success": false, "message": "…" }`. Each one validates input with Zod, authenticates, and checks the caller's role on the server.

| Method & path | Permission |
|---|---|
| `POST /api/auth/login` · `POST /api/auth/logout` · `GET /api/auth/me` · `POST /api/auth/forgot-password` · `POST /api/auth/reset-password` | public / signed in |
| `GET /api/dashboard` | all |
| `GET/POST /api/equipment` · `GET/PATCH /api/equipment/:id` · `POST /api/equipment/:id/status` | view: all · edit: owner · status: manager+ |
| `GET/POST /api/categories` · `PATCH /api/categories/:id` | view: all · edit: owner |
| `GET /api/sessions` · `GET /api/sessions/active` · `POST /api/sessions/start` · `GET /api/sessions/:id` · `GET /api/sessions/:id/estimate` · `POST /api/sessions/:id/preview` · `POST /api/sessions/:id/end` · `PATCH /api/sessions/:id/rounds` · `GET /api/sessions/:id/order` · `POST /api/sessions/:id/cancel` | all (cancel: manager+) |
| `GET/POST /api/customers` · `GET/PATCH /api/customers/:id` | view/create: all · edit: manager+ |
| `GET/POST /api/products` · `PATCH /api/products/:id` · `GET /api/products/:id` (movements) · `POST /api/products/:id/stock` · `GET/POST /api/product-categories` | view: all · manage: owner · stock: manager+ |
| `GET/POST /api/orders` · `GET /api/orders/:id` · `POST /api/orders/:id/checkout` · `POST /api/orders/:id/cancel` · `POST /api/orders/items` · `PATCH/DELETE /api/orders/items/:itemId` | all |
| `GET /api/invoices` · `GET /api/invoices/:id` · `GET /api/invoices/:id/pdf` · `POST /api/invoices/:id/cancel` | all (cancel: manager+) |
| `GET/POST /api/payments` · `POST /api/payments/verify` (manual UPI + UTR) · `POST /api/payments/:id/reverse` | record: all · UPI: manager+ or staff if enabled · reverse: manager+ |
| `POST /api/payments/webhook/razorpay` | HMAC signature |
| `GET /api/ledger/:customerId` · `GET /api/ledger/outstanding` · `POST /api/ledger/repayment` · `POST /api/ledger/adjustment` | adjust: manager+ |
| `GET /api/reports/revenue?from&to&group_by` · `GET /api/reports/export?type=revenue,invoices,payments,utilization,customers,outstanding` | manager+ |
| `GET/PATCH /api/settings` · `POST /api/settings/logo` | view: all · edit: owner |
| `GET/POST /api/staff` · `PATCH /api/staff/:id` · `GET /api/staff/:id/activity` | owner |
| `GET/POST /api/reservations` · `PATCH /api/reservations/:id` | all |
| `GET /api/public/invoices/:token` | public, read-only status |

---

## Tests and results

```bash
npm test             # 62 unit tests (Vitest)
npm run test:db      # 29 integration tests against real PostgreSQL built from the migrations
npm run typecheck
```

- **Unit tests** (`tests/unit`) cover: hourly, per-minute, package, per-round and custom pricing; ₹300/h × 1h30m = ₹450; 15/30/60-minute increments; rounding up/down/nearest; grace minutes; minimum duration; discount, tax and rounding totals; invoice items summing to the subtotal; UPI URI encoding and injection resistance; split and partial payment validation; invoice status derivation; Razorpay signature checks; ledger running balances; the role permission matrix; and report aggregation (credit not counted as collected, timezone day bucketing, utilisation).
- **DB integration tests** (`tests/db`) cover: session start and stop; **8 concurrent starts with exactly one winner**; idempotent end; full billing using the TypeScript engine plus SQL; F&B mismatch rejection; partial and split payments; credit going to the ledger; repayments; over-payment, walk-in credit and settled-invoice rejection; **6 concurrent duplicate payments processed once**; webhook de-duplication; reversals; cancellation; immutability triggers; invoice CHECK constraints; gapless invoice numbers; stock decrement, negative-stock block and return; counter sales; and **RLS** (anon and inactive users see nothing, no browser writes, the business functions can't be called from the browser, and sign-ups can't self-elevate).
- **End-to-end** (run during development against GoTrue + PostgREST + PostgreSQL with Playwright): login → start game (new customer) → duplicate start rejected (409) → add F&B → end → bill ₹666.70 incl. 18% GST → UPI QR → split 200 cash + 300 UPI(UTR) + 166.70 credit → equipment back to Available → ledger debit → repayment → 58/80 mm receipt and PDF → counter sale → reports and CSV → staff gets 403 on settings, rates, reports, reversals and staff management → disabled staff gets 401 immediately → public bill page.

CI (`.github/workflows/ci.yml`) runs the typecheck, unit tests, DB tests and production build on every push.

---

## Environment variables

| Variable | Where | Notes |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | client + server | Project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | client + server | Anon key (RLS-restricted; read-only for active staff) |
| `SUPABASE_SERVICE_ROLE_KEY` | **server only** | Never prefix with `NEXT_PUBLIC_`; used only in route handlers and services (`server-only` imports) |
| `NEXT_PUBLIC_APP_URL` | server | Public URL, used for reset links and customer bill links |
| `RAZORPAY_WEBHOOK_SECRET` | server, optional | Enables `/api/payments/webhook/razorpay` |
| `TEST_DATABASE_URL` | tests only | PostgreSQL used by `npm run test:db` |

---

## Setup (local)

```bash
npm install
cp .env.example .env.local      # fill in your Supabase project values
```

1. Create a Supabase project. Then either:
   - with the CLI: `npx supabase link --project-ref <ref>`, then `npx supabase db push`, then run `supabase/seed.sql` in the SQL editor; or
   - paste the six files in `supabase/migrations/` (in order), then `supabase/seed.sql`, into the SQL editor.
2. In **Authentication → Providers → Email**, turn **off** "Allow new users to sign up". Staff are created by the owner. Add `<APP_URL>/auth/callback` to the redirect URLs.
3. Create the first owner:
   ```bash
   npm run create-owner -- owner@yourclub.com "a-strong-password" "Owner Name"
   ```
4. `npm run dev`, sign in, open **Settings** and set the club details, UPI ID and merchant name, tax, and each equipment's rates.

**Realtime**: the migration adds the live tables to the `supabase_realtime` publication. If you created the project's publication by hand, enable Realtime for `gaming_equipment`, `gaming_sessions`, `invoices`, `payments`, `products`, `orders`, `order_items` and `customer_ledger`.

**DB tests locally** need `psql` and a PostgreSQL 15+ server: `TEST_DATABASE_URL=postgres://postgres:postgres@localhost:5432/club_test npm run test:db` (the database is recreated from the migrations each run).

## Deployment (Vercel + Supabase)

1. Push the repository and import it in Vercel. The framework preset is Next.js with no extra configuration.
2. Add the environment variables above (Production and Preview). Set `NEXT_PUBLIC_APP_URL` to the production domain.
3. Apply the migrations to the production Supabase project (`supabase db push`), run the seed once, and create the owner with `npm run create-owner` pointed at production.
4. Optional Razorpay: create a webhook for `payment.captured` pointing to `https://<domain>/api/payments/webhook/razorpay`, set `RAZORPAY_WEBHOOK_SECRET`, and include `notes.invoice_id` when creating payment links or orders.

---

## Project structure

```
app/(auth)        login, forgot/reset password
app/(dashboard)   dashboard, equipment (live floor), pos, invoices, customers, dues,
                  reservations, sessions, products, reports, staff, settings, audit
app/billing/[id]  customer payment screen + /receipt (thermal print)
app/payment/[t]   public read-only customer bill
app/api/**        route handlers (REST)
components/       ui (shadcn-style), layout, equipment, billing, pos, customers, settings, dashboard
lib/              billing engine, payments (UPI, Razorpay), auth/permissions, validations (Zod),
                  reports aggregation, ledger, supabase clients, pdf
services/         server-only business services calling transactional DB functions
supabase/         migrations + seed
tests/            unit + db integration tests
scripts/          create-owner bootstrap
```

## Known limitations

- **UPI verification without a gateway is manual by design.** A plain UPI QR gives no programmatic confirmation, so staff confirm against the merchant or bank app and enter the UTR. Automatic confirmation needs a gateway: the Razorpay webhook verifier is in place, but creating Razorpay payment links or orders with `notes.invoice_id` is not wired into the UI yet.
- **Rate limiting is in-memory**, per serverless instance. For strict global limits, back `lib/api/rate-limit.ts` with Redis (e.g. Upstash).
- **Items can't be added to an invoice once it exists.** Items are added to a running session or a counter order; to change a finalised bill, cancel it (after reversing payments) and re-bill.
- Cancelling an invoice doesn't return F&B stock automatically (the items are assumed consumed). Use a stock adjustment if needed.
- Single club and single currency (INR). Report aggregation runs in the app server over the date range, capped at one year per request; very large histories would benefit from SQL materialised views.
- Reservations block overlapping bookings but don't automatically set equipment to Reserved at the booking time. Managers set Reserved from the card, and staff start the session at the booked time.
- Supabase Realtime was not part of the automated E2E run (the local stack had no Realtime server). The UI also refreshes on polling and on window focus, so it stays correct without it.
