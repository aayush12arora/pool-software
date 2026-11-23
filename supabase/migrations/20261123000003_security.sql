-- =============================================================================
-- Row Level Security, grants and realtime.
--
-- Model: browsers (anon / authenticated keys) may only READ operational data,
-- and only when signed in as an ACTIVE staff profile. Every write happens in
-- Next.js route handlers using the service role AFTER server-side
-- authorization, through the transactional functions defined above.
-- =============================================================================

create or replace function public.current_user_role() returns public.user_role
language sql stable security definer set search_path = public as $$
  select role from public.profiles where id = auth.uid() and is_active;
$$;

create or replace function public.is_active_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and is_active);
$$;

create or replace function public.has_role(roles public.user_role[]) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select role = any (roles) from public.profiles where id = auth.uid() and is_active), false);
$$;

-- Enable RLS everywhere
alter table public.profiles            enable row level security;
alter table public.club_settings       enable row level security;
alter table public.game_categories     enable row level security;
alter table public.gaming_equipment    enable row level security;
alter table public.customers           enable row level security;
alter table public.reservations        enable row level security;
alter table public.gaming_sessions     enable row level security;
alter table public.product_categories  enable row level security;
alter table public.products            enable row level security;
alter table public.orders              enable row level security;
alter table public.order_items         enable row level security;
alter table public.inventory_movements enable row level security;
alter table public.invoices            enable row level security;
alter table public.invoice_items       enable row level security;
alter table public.payments            enable row level security;
alter table public.customer_ledger     enable row level security;
alter table public.audit_logs          enable row level security;

-- profiles: everyone sees their own; owners/managers see the team.
create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or public.has_role(array['owner','manager']::public.user_role[]));

-- Operational read access for active staff.
create policy staff_read on public.club_settings       for select to authenticated using (public.is_active_staff());
create policy staff_read on public.game_categories     for select to authenticated using (public.is_active_staff());
create policy staff_read on public.gaming_equipment    for select to authenticated using (public.is_active_staff());
create policy staff_read on public.customers           for select to authenticated using (public.is_active_staff());
create policy staff_read on public.reservations        for select to authenticated using (public.is_active_staff());
create policy staff_read on public.gaming_sessions     for select to authenticated using (public.is_active_staff());
create policy staff_read on public.product_categories  for select to authenticated using (public.is_active_staff());
create policy staff_read on public.products            for select to authenticated using (public.is_active_staff());
create policy staff_read on public.orders              for select to authenticated using (public.is_active_staff());
create policy staff_read on public.order_items         for select to authenticated using (public.is_active_staff());
create policy staff_read on public.invoices            for select to authenticated using (public.is_active_staff());
create policy staff_read on public.invoice_items       for select to authenticated using (public.is_active_staff());
create policy staff_read on public.payments            for select to authenticated using (public.is_active_staff());
create policy staff_read on public.customer_ledger     for select to authenticated using (public.is_active_staff());

-- Restricted reads
create policy managers_read on public.inventory_movements for select to authenticated
  using (public.has_role(array['owner','manager']::public.user_role[]));
create policy owner_read on public.audit_logs for select to authenticated
  using (public.has_role(array['owner']::public.user_role[]));

-- No INSERT/UPDATE/DELETE policies exist for anon/authenticated: writes are
-- server-only. Lock down business functions to the service role.
do $$
declare
  f record;
begin
  for f in
    select p.oid::regprocedure as sig
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.proname in (
         'start_session','end_session','cancel_session','create_session_invoice','create_standalone_order',
         'add_order_item','set_order_item_quantity','cancel_order','close_order','create_order_invoice',
         'record_payment','record_split_payment','record_repayment','reverse_payment','ledger_adjustment',
         'cancel_invoice','set_equipment_status','adjust_stock','now_utc','_next_invoice_number','_insert_invoice',
         '_on_invoice_settled','_ledger_append','_apply_stock_change','_pricing_snapshot')
  loop
    execute format('revoke all on function %s from public', f.sig);
    if exists (select 1 from pg_roles where rolname = 'anon') then
      execute format('revoke all on function %s from anon, authenticated', f.sig);
    end if;
    if exists (select 1 from pg_roles where rolname = 'service_role') then
      execute format('grant execute on function %s to service_role', f.sig);
    end if;
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Realtime: publish tables the live screens subscribe to (RLS still applies).
-- ---------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table
      public.gaming_equipment, public.gaming_sessions, public.invoices, public.payments,
      public.products, public.orders, public.order_items, public.customer_ledger;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Storage bucket for the club logo (public read; uploads via server only).
-- ---------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from information_schema.tables where table_schema = 'storage' and table_name = 'buckets') then
    insert into storage.buckets (id, name, public) values ('branding', 'branding', true)
    on conflict (id) do nothing;
  end if;
end $$;
