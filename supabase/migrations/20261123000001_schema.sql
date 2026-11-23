-- =============================================================================
-- Club Management System — core schema
-- Monetary values: numeric(12,2). Durations: minutes. Timestamps: timestamptz.
-- =============================================================================

create extension if not exists pgcrypto;
create extension if not exists pg_trgm;
create extension if not exists btree_gist;

-- ---------------------------------------------------------------------------
-- Enumerated types
-- ---------------------------------------------------------------------------
create type public.user_role as enum ('owner', 'manager', 'staff');
create type public.equipment_status as enum ('available', 'occupied', 'payment_pending', 'reserved', 'maintenance', 'disabled');
create type public.pricing_model as enum ('hourly', 'per_minute', 'fixed_package', 'per_round', 'custom');
create type public.rounding_policy as enum ('up', 'down', 'nearest');
create type public.session_status as enum ('active', 'ended', 'billed', 'closed', 'cancelled');
create type public.invoice_status as enum ('draft', 'pending', 'partially_paid', 'paid', 'credit', 'cancelled');
create type public.payment_method as enum ('cash', 'upi', 'card', 'credit');
create type public.payment_kind as enum ('invoice_payment', 'repayment', 'reversal');
create type public.ledger_entry_type as enum ('credit_sale', 'repayment', 'adjustment_debit', 'adjustment_credit', 'reversal');
create type public.order_status as enum ('open', 'closed', 'billed', 'cancelled');
create type public.order_type as enum ('session', 'standalone');
create type public.reservation_status as enum ('booked', 'checked_in', 'cancelled', 'no_show');

-- ---------------------------------------------------------------------------
-- Generic updated_at trigger
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- Prevent UPDATE / DELETE on append-only financial tables.
create or replace function public.prevent_mutation() returns trigger
language plpgsql as $$
begin
  raise exception 'IMMUTABLE_RECORD: % rows cannot be %d', tg_table_name, lower(tg_op);
end $$;

-- ---------------------------------------------------------------------------
-- profiles (1:1 with auth.users)
-- ---------------------------------------------------------------------------
create table public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  email       text,
  full_name   text not null default '',
  phone       text,
  role        public.user_role not null default 'staff',
  is_active   boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create trigger profiles_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();

-- New auth users always get an INACTIVE staff profile. Only the server
-- (service role) can activate a profile or elevate its role, so a stray
-- public sign-up can never obtain access.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, full_name, role, is_active)
  values (new.id, new.email, coalesce(new.raw_user_meta_data ->> 'full_name', ''), 'staff', false)
  on conflict (id) do nothing;
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- club_settings (single row)
-- ---------------------------------------------------------------------------
create table public.club_settings (
  id                          smallint primary key default 1 check (id = 1),
  club_name                   text not null default 'Cue & Paddle Club',
  logo_url                    text,
  address                     text,
  phone                       text,
  email                       text,
  gstin                       text,
  currency                    text not null default 'INR',
  timezone                    text not null default 'Asia/Kolkata',
  -- payments
  upi_enabled                 boolean not null default true,
  upi_id                      text,
  upi_merchant_name           text,
  enabled_payment_methods     public.payment_method[] not null default array['cash','upi','card','credit']::public.payment_method[],
  staff_can_verify_upi        boolean not null default true,
  gateway_provider            text not null default 'none' check (gateway_provider in ('none', 'razorpay')),
  gateway_key_id              text,
  -- billing
  tax_enabled                 boolean not null default false,
  tax_name                    text not null default 'GST',
  tax_rate                    numeric(5,2) not null default 0 check (tax_rate >= 0 and tax_rate <= 100),
  total_rounding              text not null default 'none' check (total_rounding in ('none', 'nearest_rupee')),
  staff_max_discount_percent  numeric(5,2) not null default 10 check (staff_max_discount_percent between 0 and 100),
  invoice_prefix              text not null default 'INV-',
  invoice_counter             bigint not null default 0 check (invoice_counter >= 0),
  release_equipment_on        text not null default 'payment' check (release_equipment_on in ('payment', 'invoice')),
  allow_negative_stock        boolean not null default false,
  -- receipts
  receipt_header              text,
  receipt_footer              text not null default 'Thank you for playing with us!',
  receipt_paper               text not null default '80mm' check (receipt_paper in ('58mm', '80mm')),
  -- reports
  operating_hours_per_day     numeric(4,1) not null default 12 check (operating_hours_per_day > 0 and operating_hours_per_day <= 24),
  updated_at                  timestamptz not null default now(),
  updated_by                  uuid references public.profiles (id)
);
create trigger club_settings_updated_at before update on public.club_settings
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Game categories & equipment
-- ---------------------------------------------------------------------------
create table public.game_categories (
  id           uuid primary key default gen_random_uuid(),
  name         text not null unique,
  slug         text not null unique check (slug ~ '^[a-z0-9-]+$'),
  description  text,
  color        text not null default '#10b981',
  sort_order   integer not null default 0,
  is_active    boolean not null default true,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create trigger game_categories_updated_at before update on public.game_categories
  for each row execute function public.set_updated_at();

create table public.gaming_equipment (
  id                  uuid primary key default gen_random_uuid(),
  name                text not null unique,
  category_id         uuid not null references public.game_categories (id),
  equipment_type      text not null default 'table',
  description         text,
  pricing_model       public.pricing_model not null default 'hourly',
  hourly_rate         numeric(12,2) not null default 0 check (hourly_rate >= 0),
  per_session_rate    numeric(12,2) not null default 0 check (per_session_rate >= 0),
  minimum_duration    integer not null default 0 check (minimum_duration >= 0),   -- minutes
  billing_increment   integer not null default 1 check (billing_increment between 1 and 1440), -- minutes
  rounding_policy     public.rounding_policy not null default 'up',
  rate_configuration  jsonb not null default '{}'::jsonb,
  status              public.equipment_status not null default 'available',
  maintenance_note    text,
  is_active           boolean not null default true,
  sort_order          integer not null default 0,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);
create index gaming_equipment_category_idx on public.gaming_equipment (category_id);
create trigger gaming_equipment_updated_at before update on public.gaming_equipment
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Customers
-- ---------------------------------------------------------------------------
create table public.customers (
  id          uuid primary key default gen_random_uuid(),
  full_name   text not null check (length(trim(full_name)) > 0),
  mobile      text check (mobile is null or mobile ~ '^[0-9+]{6,15}$'),
  notes       text,
  created_by  uuid references public.profiles (id),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create unique index customers_mobile_key on public.customers (mobile) where mobile is not null;
create index customers_name_trgm on public.customers using gin (full_name gin_trgm_ops);
create index customers_mobile_trgm on public.customers using gin (mobile gin_trgm_ops);
create trigger customers_updated_at before update on public.customers
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Reservations
-- ---------------------------------------------------------------------------
create table public.reservations (
  id               uuid primary key default gen_random_uuid(),
  equipment_id     uuid not null references public.gaming_equipment (id),
  customer_id      uuid references public.customers (id),
  customer_name    text not null,
  customer_mobile  text,
  starts_at        timestamptz not null,
  ends_at          timestamptz not null,
  status           public.reservation_status not null default 'booked',
  notes            text,
  created_by       uuid references public.profiles (id),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  check (ends_at > starts_at),
  -- No overlapping active bookings for the same equipment.
  constraint reservations_no_overlap exclude using gist (
    equipment_id with =, tstzrange(starts_at, ends_at) with &&
  ) where (status = 'booked')
);
create index reservations_starts_idx on public.reservations (starts_at);
create trigger reservations_updated_at before update on public.reservations
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Gaming sessions
-- ---------------------------------------------------------------------------
create table public.gaming_sessions (
  id                uuid primary key default gen_random_uuid(),
  equipment_id      uuid not null references public.gaming_equipment (id),
  customer_id       uuid references public.customers (id),
  customer_name     text not null,
  customer_mobile   text,
  notes             text,
  status            public.session_status not null default 'active',
  started_at        timestamptz not null default now(),
  ended_at          timestamptz,
  rounds            integer not null default 0 check (rounds >= 0),
  -- Pricing captured at start: rate changes never affect a running session.
  pricing_snapshot  jsonb not null,
  duration_minutes  numeric(10,2),
  billed_minutes    integer,
  gaming_charge     numeric(12,2),
  reservation_id    uuid references public.reservations (id),
  started_by        uuid references public.profiles (id),
  ended_by          uuid references public.profiles (id),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  check (ended_at is null or ended_at >= started_at),
  check ((status = 'active') = (ended_at is null) or status = 'cancelled')
);
-- Database-level guarantee: at most ONE active session per equipment.
create unique index gaming_sessions_one_active_per_equipment
  on public.gaming_sessions (equipment_id) where status in ('active', 'ended');
create index gaming_sessions_started_idx on public.gaming_sessions (started_at desc);
create index gaming_sessions_customer_idx on public.gaming_sessions (customer_id);
create index gaming_sessions_status_idx on public.gaming_sessions (status);
create trigger gaming_sessions_updated_at before update on public.gaming_sessions
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Products & inventory
-- ---------------------------------------------------------------------------
create table public.product_categories (
  id          uuid primary key default gen_random_uuid(),
  name        text not null unique,
  sort_order  integer not null default 0,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now()
);

create table public.products (
  id                   uuid primary key default gen_random_uuid(),
  name                 text not null,
  category_id          uuid not null references public.product_categories (id),
  price                numeric(12,2) not null check (price >= 0),
  cost_price           numeric(12,2) check (cost_price is null or cost_price >= 0),
  stock                integer not null default 0,
  track_inventory      boolean not null default true,
  low_stock_threshold  integer not null default 5 check (low_stock_threshold >= 0),
  sku                  text unique,
  is_active            boolean not null default true,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);
create index products_category_idx on public.products (category_id);
create trigger products_updated_at before update on public.products
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Orders (food & beverage)
-- ---------------------------------------------------------------------------
create table public.orders (
  id             uuid primary key default gen_random_uuid(),
  order_type     public.order_type not null,
  session_id     uuid references public.gaming_sessions (id),
  customer_id    uuid references public.customers (id),
  customer_name  text,
  status         public.order_status not null default 'open',
  invoice_id     uuid,  -- FK added after invoices table
  notes          text,
  created_by     uuid references public.profiles (id),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  check ((order_type = 'session') = (session_id is not null))
);
create unique index orders_one_per_session on public.orders (session_id) where session_id is not null;
create index orders_status_idx on public.orders (status);
create trigger orders_updated_at before update on public.orders
  for each row execute function public.set_updated_at();

create table public.order_items (
  id            uuid primary key default gen_random_uuid(),
  order_id      uuid not null references public.orders (id) on delete cascade,
  product_id    uuid not null references public.products (id),
  product_name  text not null,
  unit_price    numeric(12,2) not null check (unit_price >= 0),
  quantity      integer not null check (quantity > 0),
  line_total    numeric(12,2) generated always as (round(unit_price * quantity, 2)) stored,
  created_by    uuid references public.profiles (id),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index order_items_order_idx on public.order_items (order_id);
create index order_items_product_idx on public.order_items (product_id);
create trigger order_items_updated_at before update on public.order_items
  for each row execute function public.set_updated_at();

create table public.inventory_movements (
  id           uuid primary key default gen_random_uuid(),
  product_id   uuid not null references public.products (id),
  change       integer not null check (change <> 0),
  stock_after  integer not null,
  reason       text not null check (reason in ('sale', 'sale_return', 'restock', 'adjustment', 'initial')),
  order_id     uuid references public.orders (id),
  note         text,
  created_by   uuid references public.profiles (id),
  created_at   timestamptz not null default now()
);
create index inventory_movements_product_idx on public.inventory_movements (product_id, created_at desc);
create trigger inventory_movements_immutable before update or delete on public.inventory_movements
  for each row execute function public.prevent_mutation();

-- ---------------------------------------------------------------------------
-- Invoices
-- ---------------------------------------------------------------------------
create table public.invoices (
  id                   uuid primary key default gen_random_uuid(),
  invoice_number       text not null unique,
  public_token         text not null unique default encode(gen_random_bytes(18), 'hex'),
  session_id           uuid unique references public.gaming_sessions (id),
  order_id             uuid unique references public.orders (id),
  customer_id          uuid references public.customers (id),
  customer_name        text not null,
  customer_mobile      text,
  equipment_id         uuid references public.gaming_equipment (id),
  equipment_name       text,
  category_name        text,
  pricing_model        public.pricing_model,
  rate_label           text,
  hourly_rate          numeric(12,2),
  session_start        timestamptz,
  session_end          timestamptz,
  duration_minutes     numeric(10,2),
  billed_minutes       integer,
  gaming_charge        numeric(12,2) not null default 0 check (gaming_charge >= 0),
  fnb_charge           numeric(12,2) not null default 0 check (fnb_charge >= 0),
  subtotal             numeric(12,2) not null default 0,
  discount_type        text not null default 'none' check (discount_type in ('none', 'percent', 'amount')),
  discount_value       numeric(12,2) not null default 0 check (discount_value >= 0),
  discount_amount      numeric(12,2) not null default 0 check (discount_amount >= 0),
  tax_name             text,
  tax_rate             numeric(5,2) not null default 0,
  tax_amount           numeric(12,2) not null default 0 check (tax_amount >= 0),
  rounding_adjustment  numeric(12,2) not null default 0 check (abs(rounding_adjustment) < 1),
  total                numeric(12,2) not null check (total >= 0),
  amount_paid          numeric(12,2) not null default 0 check (amount_paid >= 0),
  amount_credited      numeric(12,2) not null default 0 check (amount_credited >= 0),
  balance_due          numeric(12,2) not null check (balance_due >= 0),
  status               public.invoice_status not null default 'pending',
  notes                text,
  created_by           uuid references public.profiles (id),
  settled_at           timestamptz,
  cancelled_at         timestamptz,
  cancelled_by         uuid references public.profiles (id),
  cancel_reason        text,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  -- Arithmetic integrity of every invoice
  constraint invoices_subtotal_math check (subtotal = gaming_charge + fnb_charge),
  constraint invoices_discount_math check (discount_amount <= subtotal),
  constraint invoices_total_math check (total = subtotal - discount_amount + tax_amount + rounding_adjustment),
  constraint invoices_balance_math check (
    (status = 'cancelled' and balance_due = 0)
    or (status <> 'cancelled' and balance_due = total - amount_paid - amount_credited)
  ),
  constraint invoices_source_check check (session_id is not null or order_id is not null)
);
create index invoices_created_idx on public.invoices (created_at desc);
create index invoices_customer_idx on public.invoices (customer_id);
create index invoices_status_idx on public.invoices (status);
create trigger invoices_updated_at before update on public.invoices
  for each row execute function public.set_updated_at();
create trigger invoices_no_delete before delete on public.invoices
  for each row execute function public.prevent_mutation();

alter table public.orders
  add constraint orders_invoice_fk foreign key (invoice_id) references public.invoices (id);

create table public.invoice_items (
  id           uuid primary key default gen_random_uuid(),
  invoice_id   uuid not null references public.invoices (id),
  item_type    text not null check (item_type in ('gaming', 'product')),
  description  text not null,
  quantity     numeric(10,2) not null default 1 check (quantity > 0),
  unit_price   numeric(12,2) not null default 0,
  amount       numeric(12,2) not null check (amount >= 0),
  product_id   uuid references public.products (id),
  sort_order   integer not null default 0,
  created_at   timestamptz not null default now()
);
create index invoice_items_invoice_idx on public.invoice_items (invoice_id);
create trigger invoice_items_immutable before update or delete on public.invoice_items
  for each row execute function public.prevent_mutation();

-- ---------------------------------------------------------------------------
-- Payments (append-only)
-- ---------------------------------------------------------------------------
create table public.payments (
  id                    uuid primary key default gen_random_uuid(),
  kind                  public.payment_kind not null,
  invoice_id            uuid references public.invoices (id),
  customer_id           uuid references public.customers (id),
  method                public.payment_method not null,
  amount                numeric(12,2) not null check (amount <> 0),
  reference             text,
  verification_source   text not null default 'manual' check (verification_source in ('manual', 'gateway', 'system')),
  gateway               text,
  gateway_payment_id    text unique,
  idempotency_key       text unique,
  reverses_payment_id   uuid unique references public.payments (id),
  notes                 text,
  received_by           uuid references public.profiles (id),
  created_at            timestamptz not null default now(),
  constraint payments_sign_check check ((kind = 'reversal') = (amount < 0)),
  constraint payments_reversal_link check ((kind = 'reversal') = (reverses_payment_id is not null)),
  constraint payments_repayment_check check (kind <> 'repayment' or (method <> 'credit' and customer_id is not null and invoice_id is null)),
  constraint payments_invoice_check check (kind <> 'invoice_payment' or invoice_id is not null),
  constraint payments_credit_customer check (method <> 'credit' or customer_id is not null)
);
create index payments_invoice_idx on public.payments (invoice_id);
create index payments_customer_idx on public.payments (customer_id);
create index payments_created_idx on public.payments (created_at desc);
create trigger payments_immutable before update or delete on public.payments
  for each row execute function public.prevent_mutation();

-- ---------------------------------------------------------------------------
-- Customer ledger (udhaar) — append-only; debit = customer owes more,
-- credit = customer's dues reduced. balance_after = running balance.
-- ---------------------------------------------------------------------------
create table public.customer_ledger (
  id             uuid primary key default gen_random_uuid(),
  customer_id    uuid not null references public.customers (id),
  invoice_id     uuid references public.invoices (id),
  payment_id     uuid references public.payments (id),
  entry_type     public.ledger_entry_type not null,
  debit          numeric(12,2) not null default 0 check (debit >= 0),
  credit         numeric(12,2) not null default 0 check (credit >= 0),
  balance_after  numeric(12,2) not null,
  description    text not null,
  created_by     uuid references public.profiles (id),
  created_at     timestamptz not null default clock_timestamp(),
  check ((debit > 0) <> (credit > 0))
);
create index customer_ledger_customer_idx on public.customer_ledger (customer_id, created_at);
create trigger customer_ledger_immutable before update or delete on public.customer_ledger
  for each row execute function public.prevent_mutation();

-- Balances are always derived from ledger transactions.
create view public.customer_balances with (security_invoker = true) as
select c.id as customer_id,
       c.full_name,
       c.mobile,
       coalesce(sum(l.debit), 0)::numeric(12,2) as total_debit,
       coalesce(sum(l.credit), 0)::numeric(12,2) as total_credit,
       coalesce(sum(l.debit - l.credit), 0)::numeric(12,2) as balance,
       max(l.created_at) as last_entry_at
from public.customers c
left join public.customer_ledger l on l.customer_id = c.id
group by c.id;

-- ---------------------------------------------------------------------------
-- Audit log (append-only)
-- ---------------------------------------------------------------------------
create table public.audit_logs (
  id           uuid primary key default gen_random_uuid(),
  actor_id     uuid references public.profiles (id),
  action       text not null,
  entity_type  text not null,
  entity_id    text,
  details      jsonb not null default '{}'::jsonb,
  ip_address   text,
  created_at   timestamptz not null default now()
);
create index audit_logs_created_idx on public.audit_logs (created_at desc);
create index audit_logs_actor_idx on public.audit_logs (actor_id, created_at desc);
create trigger audit_logs_immutable before update or delete on public.audit_logs
  for each row execute function public.prevent_mutation();
