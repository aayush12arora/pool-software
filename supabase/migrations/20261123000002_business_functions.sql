-- =============================================================================
-- Transactional business functions.
-- All functions are executed ONLY by the server (service_role) from Next.js
-- route handlers after authentication + authorization. Errors are raised as
--   'ERROR_CODE: human readable message'
-- and mapped to API responses by lib/api/errors.ts.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Pricing snapshot of an equipment row
-- ---------------------------------------------------------------------------
create or replace function public._pricing_snapshot(e public.gaming_equipment, category_name text)
returns jsonb language sql immutable as $$
  select jsonb_build_object(
    'equipment_name', e.name,
    'category_name', category_name,
    'pricing_model', e.pricing_model,
    'hourly_rate', e.hourly_rate,
    'per_session_rate', e.per_session_rate,
    'minimum_duration', e.minimum_duration,
    'billing_increment', e.billing_increment,
    'rounding_policy', e.rounding_policy,
    'rate_configuration', e.rate_configuration
  );
$$;

-- ---------------------------------------------------------------------------
-- start_session
-- ---------------------------------------------------------------------------
create or replace function public.start_session(
  p_equipment_id uuid,
  p_customer_id uuid,
  p_customer_name text,
  p_customer_mobile text,
  p_notes text,
  p_staff_id uuid,
  p_reservation_id uuid default null
) returns public.gaming_sessions
language plpgsql as $$
declare
  v_equipment public.gaming_equipment;
  v_category text;
  v_customer public.customers;
  v_session public.gaming_sessions;
  v_name text := nullif(trim(coalesce(p_customer_name, '')), '');
  v_mobile text := nullif(trim(coalesce(p_customer_mobile, '')), '');
begin
  -- Row lock serialises concurrent start attempts on the same equipment.
  select * into v_equipment from public.gaming_equipment where id = p_equipment_id for update;
  if not found then
    raise exception 'NOT_FOUND: Equipment not found';
  end if;
  if not v_equipment.is_active then
    raise exception 'EQUIPMENT_INACTIVE: % is disabled', v_equipment.name;
  end if;
  if v_equipment.status not in ('available', 'reserved') then
    raise exception 'EQUIPMENT_NOT_AVAILABLE: % is currently %', v_equipment.name, replace(v_equipment.status::text, '_', ' ');
  end if;

  select name into v_category from public.game_categories where id = v_equipment.category_id;

  if p_customer_id is not null then
    select * into v_customer from public.customers where id = p_customer_id;
    if not found then
      raise exception 'NOT_FOUND: Customer not found';
    end if;
    v_name := v_customer.full_name;
    v_mobile := v_customer.mobile;
  end if;

  insert into public.gaming_sessions (
    equipment_id, customer_id, customer_name, customer_mobile, notes, status,
    started_at, pricing_snapshot, reservation_id, started_by
  ) values (
    v_equipment.id, p_customer_id, coalesce(v_name, 'Walk-in'), v_mobile, nullif(trim(coalesce(p_notes, '')), ''),
    'active', now(), public._pricing_snapshot(v_equipment, v_category), p_reservation_id, p_staff_id
  ) returning * into v_session;

  update public.gaming_equipment set status = 'occupied' where id = v_equipment.id;

  if p_reservation_id is not null then
    update public.reservations set status = 'checked_in'
     where id = p_reservation_id and equipment_id = v_equipment.id and status = 'booked';
  end if;

  return v_session;
exception
  when unique_violation then
    raise exception 'EQUIPMENT_NOT_AVAILABLE: A session is already running on this equipment';
end $$;

-- ---------------------------------------------------------------------------
-- end_session — records the server-side end timestamp. Idempotent: calling
-- it again on an already-ended (not yet billed) session returns it unchanged.
-- ---------------------------------------------------------------------------
create or replace function public.end_session(
  p_session_id uuid,
  p_staff_id uuid,
  p_rounds integer default null
) returns public.gaming_sessions
language plpgsql as $$
declare
  v_session public.gaming_sessions;
begin
  select * into v_session from public.gaming_sessions where id = p_session_id for update;
  if not found then
    raise exception 'NOT_FOUND: Session not found';
  end if;
  if v_session.status = 'ended' then
    return v_session;
  end if;
  if v_session.status <> 'active' then
    raise exception 'SESSION_NOT_ACTIVE: Session is already %', v_session.status;
  end if;

  update public.gaming_sessions
     set ended_at = now(),
         ended_by = p_staff_id,
         status = 'ended',
         rounds = coalesce(p_rounds, rounds)
   where id = p_session_id
  returning * into v_session;

  -- Freeze the session's F&B order: no more items can be added.
  update public.orders set status = 'closed' where session_id = p_session_id and status = 'open';

  return v_session;
end $$;

-- ---------------------------------------------------------------------------
-- cancel_session — manager action for sessions started by mistake.
-- ---------------------------------------------------------------------------
create or replace function public.cancel_session(p_session_id uuid, p_staff_id uuid, p_reason text)
returns public.gaming_sessions
language plpgsql as $$
declare
  v_session public.gaming_sessions;
  v_items integer;
begin
  select * into v_session from public.gaming_sessions where id = p_session_id for update;
  if not found then
    raise exception 'NOT_FOUND: Session not found';
  end if;
  if v_session.status not in ('active', 'ended') then
    raise exception 'SESSION_NOT_ACTIVE: Only running sessions can be cancelled';
  end if;
  select count(*) into v_items
    from public.order_items oi join public.orders o on o.id = oi.order_id
   where o.session_id = p_session_id;
  if v_items > 0 then
    raise exception 'SESSION_HAS_ITEMS: Remove food & beverage items before cancelling the session';
  end if;

  update public.gaming_sessions
     set status = 'cancelled', ended_at = coalesce(ended_at, now()), ended_by = p_staff_id,
         notes = concat_ws(E'\n', notes, 'Cancelled: ' || coalesce(p_reason, ''))
   where id = p_session_id returning * into v_session;
  update public.orders set status = 'cancelled' where session_id = p_session_id;
  update public.gaming_equipment set status = 'available'
   where id = v_session.equipment_id and status = 'occupied';
  return v_session;
end $$;

-- ---------------------------------------------------------------------------
-- Internal: allocate the next gapless invoice number (row-locked counter).
-- ---------------------------------------------------------------------------
create or replace function public._next_invoice_number() returns text
language plpgsql as $$
declare
  v_prefix text;
  v_counter bigint;
begin
  update public.club_settings set invoice_counter = invoice_counter + 1
   where id = 1 returning invoice_prefix, invoice_counter into v_prefix, v_counter;
  if not found then
    raise exception 'CONFIG_MISSING: Club settings row is missing';
  end if;
  return v_prefix || lpad(v_counter::text, 6, '0');
end $$;

-- ---------------------------------------------------------------------------
-- Internal: post-settlement workflow (invoice fully paid / moved to credit).
-- ---------------------------------------------------------------------------
create or replace function public._on_invoice_settled(p_invoice public.invoices)
returns void language plpgsql as $$
begin
  if p_invoice.session_id is not null then
    update public.gaming_sessions set status = 'closed'
     where id = p_invoice.session_id and status = 'billed';
    update public.gaming_equipment set status = 'available'
     where id = p_invoice.equipment_id and status = 'payment_pending'
       and not exists (
         select 1 from public.gaming_sessions s
          where s.equipment_id = p_invoice.equipment_id and s.status in ('active', 'ended')
       );
  end if;
end $$;

create or replace function public._invoice_status(p_total numeric, p_paid numeric, p_credited numeric)
returns public.invoice_status language sql immutable as $$
  select case
    when p_total - p_paid - p_credited <= 0 and p_credited > 0 then 'credit'::public.invoice_status
    when p_total - p_paid - p_credited <= 0 then 'paid'::public.invoice_status
    when p_paid + p_credited > 0 then 'partially_paid'::public.invoice_status
    else 'pending'::public.invoice_status
  end;
$$;

-- ---------------------------------------------------------------------------
-- Internal: insert an invoice + its items from server-computed figures.
-- ---------------------------------------------------------------------------
create or replace function public._insert_invoice(p_invoice jsonb, p_items jsonb, p_staff_id uuid)
returns public.invoices
language plpgsql as $$
declare
  v_invoice public.invoices;
  v_item jsonb;
  v_i integer := 0;
  v_items_total numeric(12,2) := 0;
  v_total numeric(12,2) := (p_invoice ->> 'total')::numeric;
begin
  insert into public.invoices (
    invoice_number, session_id, order_id, customer_id, customer_name, customer_mobile,
    equipment_id, equipment_name, category_name, pricing_model, rate_label, hourly_rate,
    session_start, session_end, duration_minutes, billed_minutes,
    gaming_charge, fnb_charge, subtotal, discount_type, discount_value, discount_amount,
    tax_name, tax_rate, tax_amount, rounding_adjustment, total,
    amount_paid, amount_credited, balance_due, status, notes, created_by, settled_at
  ) values (
    public._next_invoice_number(),
    (p_invoice ->> 'session_id')::uuid,
    (p_invoice ->> 'order_id')::uuid,
    (p_invoice ->> 'customer_id')::uuid,
    coalesce(p_invoice ->> 'customer_name', 'Walk-in'),
    p_invoice ->> 'customer_mobile',
    (p_invoice ->> 'equipment_id')::uuid,
    p_invoice ->> 'equipment_name',
    p_invoice ->> 'category_name',
    (p_invoice ->> 'pricing_model')::public.pricing_model,
    p_invoice ->> 'rate_label',
    (p_invoice ->> 'hourly_rate')::numeric,
    (p_invoice ->> 'session_start')::timestamptz,
    (p_invoice ->> 'session_end')::timestamptz,
    (p_invoice ->> 'duration_minutes')::numeric,
    (p_invoice ->> 'billed_minutes')::integer,
    (p_invoice ->> 'gaming_charge')::numeric,
    (p_invoice ->> 'fnb_charge')::numeric,
    (p_invoice ->> 'subtotal')::numeric,
    coalesce(p_invoice ->> 'discount_type', 'none'),
    coalesce((p_invoice ->> 'discount_value')::numeric, 0),
    coalesce((p_invoice ->> 'discount_amount')::numeric, 0),
    p_invoice ->> 'tax_name',
    coalesce((p_invoice ->> 'tax_rate')::numeric, 0),
    coalesce((p_invoice ->> 'tax_amount')::numeric, 0),
    coalesce((p_invoice ->> 'rounding_adjustment')::numeric, 0),
    v_total,
    0, 0, v_total,
    case when v_total = 0 then 'paid'::public.invoice_status else 'pending'::public.invoice_status end,
    p_invoice ->> 'notes',
    p_staff_id,
    case when v_total = 0 then now() end
  ) returning * into v_invoice;

  for v_item in select * from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) loop
    insert into public.invoice_items (invoice_id, item_type, description, quantity, unit_price, amount, product_id, sort_order)
    values (
      v_invoice.id, v_item ->> 'item_type', v_item ->> 'description',
      coalesce((v_item ->> 'quantity')::numeric, 1), coalesce((v_item ->> 'unit_price')::numeric, 0),
      (v_item ->> 'amount')::numeric, (v_item ->> 'product_id')::uuid, v_i
    );
    v_items_total := v_items_total + (v_item ->> 'amount')::numeric;
    v_i := v_i + 1;
  end loop;

  if v_items_total <> v_invoice.subtotal then
    raise exception 'INVOICE_MISMATCH: Invoice items (%) do not add up to subtotal (%)', v_items_total, v_invoice.subtotal;
  end if;

  return v_invoice;
end $$;

-- ---------------------------------------------------------------------------
-- create_session_invoice — called after end_session with figures computed by
-- the server billing engine from the DB timestamps. Verifies F&B totals
-- against the stored order items and moves the session to payment pending.
-- ---------------------------------------------------------------------------
create or replace function public.create_session_invoice(p_session_id uuid, p_invoice jsonb, p_items jsonb, p_staff_id uuid)
returns public.invoices
language plpgsql as $$
declare
  v_session public.gaming_sessions;
  v_invoice public.invoices;
  v_fnb numeric(12,2);
  v_release text;
begin
  select * into v_session from public.gaming_sessions where id = p_session_id for update;
  if not found then
    raise exception 'NOT_FOUND: Session not found';
  end if;
  if v_session.status <> 'ended' then
    if exists (select 1 from public.invoices where session_id = p_session_id) then
      raise exception 'ALREADY_INVOICED: This session already has an invoice';
    end if;
    raise exception 'SESSION_NOT_ENDED: Session must be ended before billing';
  end if;

  select coalesce(sum(oi.line_total), 0) into v_fnb
    from public.order_items oi join public.orders o on o.id = oi.order_id
   where o.session_id = p_session_id and o.status in ('open', 'closed');
  if v_fnb <> (p_invoice ->> 'fnb_charge')::numeric then
    raise exception 'INVOICE_MISMATCH: Food & beverage total changed, please retry';
  end if;

  v_invoice := public._insert_invoice(
    p_invoice || jsonb_build_object('session_id', p_session_id, 'order_id', null,
                                    'customer_id', v_session.customer_id,
                                    'customer_name', v_session.customer_name,
                                    'customer_mobile', v_session.customer_mobile,
                                    'equipment_id', v_session.equipment_id,
                                    'session_start', v_session.started_at,
                                    'session_end', v_session.ended_at),
    p_items, p_staff_id);

  update public.gaming_sessions
     set status = 'billed',
         duration_minutes = (p_invoice ->> 'duration_minutes')::numeric,
         billed_minutes = (p_invoice ->> 'billed_minutes')::integer,
         gaming_charge = (p_invoice ->> 'gaming_charge')::numeric
   where id = p_session_id;

  update public.orders set status = 'billed', invoice_id = v_invoice.id
   where session_id = p_session_id and status in ('open', 'closed');

  select release_equipment_on into v_release from public.club_settings where id = 1;
  update public.gaming_equipment
     set status = case when v_release = 'invoice' then 'available'::public.equipment_status
                       else 'payment_pending'::public.equipment_status end
   where id = v_session.equipment_id and status = 'occupied';

  if v_invoice.status = 'paid' then
    perform public._on_invoice_settled(v_invoice);
  end if;
  return v_invoice;
end $$;

-- ---------------------------------------------------------------------------
-- Food & beverage orders
-- ---------------------------------------------------------------------------
create or replace function public.create_standalone_order(p_customer_id uuid, p_customer_name text, p_staff_id uuid)
returns public.orders language plpgsql as $$
declare
  v_order public.orders;
  v_name text := nullif(trim(coalesce(p_customer_name, '')), '');
begin
  if p_customer_id is not null then
    select full_name into v_name from public.customers where id = p_customer_id;
    if not found then raise exception 'NOT_FOUND: Customer not found'; end if;
  end if;
  insert into public.orders (order_type, customer_id, customer_name, created_by)
  values ('standalone', p_customer_id, coalesce(v_name, 'Walk-in'), p_staff_id)
  returning * into v_order;
  return v_order;
end $$;

create or replace function public._apply_stock_change(
  p_product_id uuid, p_change integer, p_reason text, p_order_id uuid, p_note text, p_staff_id uuid
) returns public.products language plpgsql as $$
declare
  v_product public.products;
  v_allow_negative boolean;
begin
  select * into v_product from public.products where id = p_product_id for update;
  if not found then raise exception 'NOT_FOUND: Product not found'; end if;
  if not v_product.track_inventory or p_change = 0 then
    return v_product;
  end if;
  select allow_negative_stock into v_allow_negative from public.club_settings where id = 1;
  if v_product.stock + p_change < 0 and not coalesce(v_allow_negative, false) then
    raise exception 'INSUFFICIENT_STOCK: Only % of % in stock', v_product.stock, v_product.name;
  end if;
  update public.products set stock = stock + p_change where id = p_product_id returning * into v_product;
  insert into public.inventory_movements (product_id, change, stock_after, reason, order_id, note, created_by)
  values (p_product_id, p_change, v_product.stock, p_reason, p_order_id, p_note, p_staff_id);
  return v_product;
end $$;

-- Add a product to an active session (p_session_id) or open standalone order (p_order_id).
create or replace function public.add_order_item(
  p_session_id uuid, p_order_id uuid, p_product_id uuid, p_quantity integer, p_staff_id uuid
) returns public.order_items language plpgsql as $$
declare
  v_session public.gaming_sessions;
  v_order public.orders;
  v_product public.products;
  v_item public.order_items;
begin
  if p_quantity is null or p_quantity <= 0 then
    raise exception 'VALIDATION: Quantity must be positive';
  end if;

  if p_session_id is not null then
    select * into v_session from public.gaming_sessions where id = p_session_id for update;
    if not found then raise exception 'NOT_FOUND: Session not found'; end if;
    if v_session.status <> 'active' then
      raise exception 'SESSION_NOT_ACTIVE: Items can only be added to a running session';
    end if;
    select * into v_order from public.orders where session_id = p_session_id for update;
    if not found then
      insert into public.orders (order_type, session_id, customer_id, customer_name, created_by)
      values ('session', p_session_id, v_session.customer_id, v_session.customer_name, p_staff_id)
      returning * into v_order;
    end if;
  else
    select * into v_order from public.orders where id = p_order_id for update;
    if not found then raise exception 'NOT_FOUND: Order not found'; end if;
  end if;

  if v_order.status <> 'open' then
    raise exception 'ORDER_CLOSED: This order can no longer be modified';
  end if;

  select * into v_product from public.products where id = p_product_id;
  if not found or not v_product.is_active then
    raise exception 'PRODUCT_UNAVAILABLE: Product is not available';
  end if;

  perform public._apply_stock_change(p_product_id, -p_quantity, 'sale', v_order.id, null, p_staff_id);

  update public.order_items set quantity = quantity + p_quantity
   where order_id = v_order.id and product_id = p_product_id and unit_price = v_product.price
  returning * into v_item;
  if not found then
    insert into public.order_items (order_id, product_id, product_name, unit_price, quantity, created_by)
    values (v_order.id, p_product_id, v_product.name, v_product.price, p_quantity, p_staff_id)
    returning * into v_item;
  end if;
  return v_item;
end $$;

-- Change quantity of an order line (0 removes it). Only while the order is open.
create or replace function public.set_order_item_quantity(p_item_id uuid, p_quantity integer, p_staff_id uuid)
returns public.order_items language plpgsql as $$
declare
  v_item public.order_items;
  v_order public.orders;
  v_delta integer;
begin
  if p_quantity is null or p_quantity < 0 then
    raise exception 'VALIDATION: Quantity cannot be negative';
  end if;
  select * into v_item from public.order_items where id = p_item_id;
  if not found then raise exception 'NOT_FOUND: Item not found'; end if;
  select * into v_order from public.orders where id = v_item.order_id for update;
  if v_order.status <> 'open' then
    raise exception 'ORDER_CLOSED: This order can no longer be modified';
  end if;
  select * into v_item from public.order_items where id = p_item_id for update;

  v_delta := p_quantity - v_item.quantity;   -- positive = more sold
  if v_delta <> 0 then
    perform public._apply_stock_change(v_item.product_id, -v_delta,
      case when v_delta > 0 then 'sale' else 'sale_return' end, v_order.id, null, p_staff_id);
  end if;

  if p_quantity = 0 then
    delete from public.order_items where id = p_item_id;
  else
    update public.order_items set quantity = p_quantity where id = p_item_id returning * into v_item;
  end if;
  return v_item;
end $$;

create or replace function public.cancel_order(p_order_id uuid, p_staff_id uuid)
returns public.orders language plpgsql as $$
declare
  v_order public.orders;
  v_item public.order_items;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then raise exception 'NOT_FOUND: Order not found'; end if;
  if v_order.status <> 'open' or v_order.order_type <> 'standalone' then
    raise exception 'ORDER_CLOSED: Only open counter orders can be cancelled';
  end if;
  for v_item in select * from public.order_items where order_id = p_order_id loop
    perform public._apply_stock_change(v_item.product_id, v_item.quantity, 'sale_return', p_order_id, 'Order cancelled', p_staff_id);
  end loop;
  update public.orders set status = 'cancelled' where id = p_order_id returning * into v_order;
  return v_order;
end $$;

-- Freeze a standalone order prior to invoicing (two-step like end_session).
create or replace function public.close_order(p_order_id uuid)
returns public.orders language plpgsql as $$
declare
  v_order public.orders;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then raise exception 'NOT_FOUND: Order not found'; end if;
  if v_order.order_type <> 'standalone' then
    raise exception 'VALIDATION: Session orders are billed when the session ends';
  end if;
  if v_order.status = 'closed' then return v_order; end if;
  if v_order.status <> 'open' then
    raise exception 'ORDER_CLOSED: Order is already %', v_order.status;
  end if;
  if not exists (select 1 from public.order_items where order_id = p_order_id) then
    raise exception 'VALIDATION: Add at least one item before checkout';
  end if;
  update public.orders set status = 'closed' where id = p_order_id returning * into v_order;
  return v_order;
end $$;

create or replace function public.create_order_invoice(p_order_id uuid, p_invoice jsonb, p_items jsonb, p_staff_id uuid)
returns public.invoices language plpgsql as $$
declare
  v_order public.orders;
  v_invoice public.invoices;
  v_fnb numeric(12,2);
  v_mobile text;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then raise exception 'NOT_FOUND: Order not found'; end if;
  if v_order.status = 'billed' then
    raise exception 'ALREADY_INVOICED: This order already has an invoice';
  end if;
  if v_order.status <> 'closed' then
    raise exception 'VALIDATION: Order must be closed before billing';
  end if;
  select coalesce(sum(line_total), 0) into v_fnb from public.order_items where order_id = p_order_id;
  if v_fnb <> (p_invoice ->> 'fnb_charge')::numeric or (p_invoice ->> 'gaming_charge')::numeric <> 0 then
    raise exception 'INVOICE_MISMATCH: Order total changed, please retry';
  end if;
  if v_order.customer_id is not null then
    select mobile into v_mobile from public.customers where id = v_order.customer_id;
  end if;

  v_invoice := public._insert_invoice(
    p_invoice || jsonb_build_object('order_id', p_order_id, 'session_id', null,
                                    'customer_id', v_order.customer_id,
                                    'customer_name', v_order.customer_name,
                                    'customer_mobile', v_mobile,
                                    'equipment_id', null),
    p_items, p_staff_id);
  update public.orders set status = 'billed', invoice_id = v_invoice.id where id = p_order_id;
  return v_invoice;
end $$;

-- ---------------------------------------------------------------------------
-- Ledger helper: append an entry with a correct running balance.
-- Caller must hold the customer row lock.
-- ---------------------------------------------------------------------------
create or replace function public._ledger_append(
  p_customer_id uuid, p_invoice_id uuid, p_payment_id uuid, p_type public.ledger_entry_type,
  p_debit numeric, p_credit numeric, p_description text, p_staff_id uuid
) returns public.customer_ledger language plpgsql as $$
declare
  v_balance numeric(12,2);
  v_entry public.customer_ledger;
begin
  select coalesce(sum(debit - credit), 0) into v_balance
    from public.customer_ledger where customer_id = p_customer_id;
  insert into public.customer_ledger (customer_id, invoice_id, payment_id, entry_type, debit, credit, balance_after, description, created_by)
  values (p_customer_id, p_invoice_id, p_payment_id, p_type, coalesce(p_debit, 0), coalesce(p_credit, 0),
          v_balance + coalesce(p_debit, 0) - coalesce(p_credit, 0), p_description, p_staff_id)
  returning * into v_entry;
  return v_entry;
end $$;

-- ---------------------------------------------------------------------------
-- record_payment — the ONLY way an invoice balance is reduced.
-- Idempotent on p_idempotency_key and p_gateway_payment_id.
-- ---------------------------------------------------------------------------
create or replace function public.record_payment(
  p_invoice_id uuid,
  p_method public.payment_method,
  p_amount numeric,
  p_reference text,
  p_verification_source text,
  p_gateway text,
  p_gateway_payment_id text,
  p_idempotency_key text,
  p_notes text,
  p_staff_id uuid
) returns public.payments
language plpgsql as $$
declare
  v_invoice public.invoices;
  v_payment public.payments;
  v_amount numeric(12,2) := round(p_amount, 2);
  v_enabled public.payment_method[];
begin
  if p_idempotency_key is not null then
    select * into v_payment from public.payments where idempotency_key = p_idempotency_key;
    if found then return v_payment; end if;
  end if;
  if p_gateway_payment_id is not null then
    select * into v_payment from public.payments where gateway_payment_id = p_gateway_payment_id;
    if found then return v_payment; end if;
  end if;

  if v_amount is null or v_amount <= 0 then
    raise exception 'VALIDATION: Payment amount must be positive';
  end if;

  select * into v_invoice from public.invoices where id = p_invoice_id for update;
  if not found then raise exception 'NOT_FOUND: Invoice not found'; end if;

  -- Re-check idempotency under the invoice lock (concurrent duplicate submits).
  if p_idempotency_key is not null then
    select * into v_payment from public.payments where idempotency_key = p_idempotency_key;
    if found then return v_payment; end if;
  end if;
  if p_gateway_payment_id is not null then
    select * into v_payment from public.payments where gateway_payment_id = p_gateway_payment_id;
    if found then return v_payment; end if;
  end if;

  if v_invoice.status = 'cancelled' then
    raise exception 'INVOICE_CANCELLED: Invoice is cancelled';
  end if;
  if v_invoice.balance_due <= 0 then
    raise exception 'INVOICE_SETTLED: Invoice has no outstanding balance';
  end if;
  if v_amount > v_invoice.balance_due then
    raise exception 'AMOUNT_EXCEEDS_BALANCE: Amount % exceeds balance due %', v_amount, v_invoice.balance_due;
  end if;
  select enabled_payment_methods into v_enabled from public.club_settings where id = 1;
  if p_verification_source <> 'gateway' and not (p_method = any (v_enabled)) then
    raise exception 'METHOD_DISABLED: % payments are disabled', p_method;
  end if;
  if p_method = 'credit' and v_invoice.customer_id is null then
    raise exception 'CUSTOMER_REQUIRED: Credit (udhaar) requires a registered customer on the invoice';
  end if;

  insert into public.payments (kind, invoice_id, customer_id, method, amount, reference, verification_source,
                               gateway, gateway_payment_id, idempotency_key, notes, received_by)
  values ('invoice_payment', v_invoice.id, v_invoice.customer_id, p_method, v_amount, nullif(trim(coalesce(p_reference, '')), ''),
          coalesce(p_verification_source, 'manual'), p_gateway, p_gateway_payment_id, p_idempotency_key, p_notes, p_staff_id)
  returning * into v_payment;

  if p_method = 'credit' then
    perform 1 from public.customers where id = v_invoice.customer_id for update;
    perform public._ledger_append(v_invoice.customer_id, v_invoice.id, v_payment.id, 'credit_sale',
      v_amount, 0, 'Credit on invoice ' || v_invoice.invoice_number, p_staff_id);
  end if;

  update public.invoices
     set amount_paid = amount_paid + case when p_method = 'credit' then 0 else v_amount end,
         amount_credited = amount_credited + case when p_method = 'credit' then v_amount else 0 end,
         balance_due = balance_due - v_amount,
         status = public._invoice_status(total,
                    amount_paid + case when p_method = 'credit' then 0 else v_amount end,
                    amount_credited + case when p_method = 'credit' then v_amount else 0 end),
         settled_at = case when balance_due - v_amount = 0 then now() else settled_at end
   where id = v_invoice.id
  returning * into v_invoice;

  if v_invoice.balance_due = 0 then
    perform public._on_invoice_settled(v_invoice);
  end if;

  return v_payment;
end $$;

-- Split payment: all parts succeed or none (single transaction).
-- p_splits: [{"method":"cash","amount":200,"reference":null}, ...]
create or replace function public.record_split_payment(
  p_invoice_id uuid, p_splits jsonb, p_idempotency_key text, p_notes text, p_staff_id uuid
) returns setof public.payments
language plpgsql as $$
declare
  v_split jsonb;
  v_i integer := 0;
  v_sum numeric(12,2) := 0;
  v_balance numeric(12,2);
begin
  if jsonb_typeof(p_splits) <> 'array' or jsonb_array_length(p_splits) = 0 then
    raise exception 'VALIDATION: At least one payment line is required';
  end if;
  -- Replay of an already-processed split submission returns the stored rows.
  if p_idempotency_key is not null and exists (select 1 from public.payments where idempotency_key = p_idempotency_key || ':0') then
    return query select * from public.payments where idempotency_key like p_idempotency_key || ':%' order by created_at, idempotency_key;
    return;
  end if;

  select balance_due into v_balance from public.invoices where id = p_invoice_id for update;
  if not found then raise exception 'NOT_FOUND: Invoice not found'; end if;
  select coalesce(sum((s ->> 'amount')::numeric), 0) into v_sum from jsonb_array_elements(p_splits) s;
  if v_sum > v_balance then
    raise exception 'AMOUNT_EXCEEDS_BALANCE: Split total % exceeds balance due %', v_sum, v_balance;
  end if;

  for v_split in select * from jsonb_array_elements(p_splits) loop
    return next public.record_payment(
      p_invoice_id, (v_split ->> 'method')::public.payment_method, (v_split ->> 'amount')::numeric,
      v_split ->> 'reference', 'manual', null, null,
      case when p_idempotency_key is null then null else p_idempotency_key || ':' || v_i end,
      p_notes, p_staff_id);
    v_i := v_i + 1;
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- record_repayment — customer pays down outstanding udhaar.
-- ---------------------------------------------------------------------------
create or replace function public.record_repayment(
  p_customer_id uuid, p_amount numeric, p_method public.payment_method, p_reference text,
  p_idempotency_key text, p_notes text, p_staff_id uuid
) returns public.payments language plpgsql as $$
declare
  v_payment public.payments;
  v_balance numeric(12,2);
  v_amount numeric(12,2) := round(p_amount, 2);
begin
  if p_idempotency_key is not null then
    select * into v_payment from public.payments where idempotency_key = p_idempotency_key;
    if found then return v_payment; end if;
  end if;
  if p_method = 'credit' then
    raise exception 'VALIDATION: Repayments must be made by cash, UPI or card';
  end if;
  if v_amount is null or v_amount <= 0 then
    raise exception 'VALIDATION: Repayment amount must be positive';
  end if;
  perform 1 from public.customers where id = p_customer_id for update;
  if not found then raise exception 'NOT_FOUND: Customer not found'; end if;
  if p_idempotency_key is not null then
    select * into v_payment from public.payments where idempotency_key = p_idempotency_key;
    if found then return v_payment; end if;
  end if;

  select coalesce(sum(debit - credit), 0) into v_balance from public.customer_ledger where customer_id = p_customer_id;
  if v_amount > v_balance then
    raise exception 'AMOUNT_EXCEEDS_BALANCE: Repayment % exceeds outstanding balance %', v_amount, v_balance;
  end if;

  insert into public.payments (kind, customer_id, method, amount, reference, verification_source, idempotency_key, notes, received_by)
  values ('repayment', p_customer_id, p_method, v_amount, nullif(trim(coalesce(p_reference, '')), ''), 'manual', p_idempotency_key, p_notes, p_staff_id)
  returning * into v_payment;

  perform public._ledger_append(p_customer_id, null, v_payment.id, 'repayment', 0, v_amount,
    'Repayment via ' || upper(p_method::text) || coalesce(' (' || nullif(trim(coalesce(p_reference, '')), '') || ')', ''), p_staff_id);
  return v_payment;
end $$;

-- ---------------------------------------------------------------------------
-- reverse_payment — corrections never delete; they append a reversal.
-- ---------------------------------------------------------------------------
create or replace function public.reverse_payment(p_payment_id uuid, p_reason text, p_staff_id uuid)
returns public.payments language plpgsql as $$
declare
  v_original public.payments;
  v_reversal public.payments;
  v_invoice public.invoices;
begin
  if nullif(trim(coalesce(p_reason, '')), '') is null then
    raise exception 'VALIDATION: A reason is required to reverse a payment';
  end if;
  select * into v_original from public.payments where id = p_payment_id for update;
  if not found then raise exception 'NOT_FOUND: Payment not found'; end if;
  if v_original.kind = 'reversal' then
    raise exception 'VALIDATION: A reversal cannot itself be reversed';
  end if;
  if exists (select 1 from public.payments where reverses_payment_id = p_payment_id) then
    raise exception 'ALREADY_REVERSED: This payment has already been reversed';
  end if;

  if v_original.invoice_id is not null then
    select * into v_invoice from public.invoices where id = v_original.invoice_id for update;
  end if;
  if v_original.customer_id is not null then
    perform 1 from public.customers where id = v_original.customer_id for update;
  end if;

  insert into public.payments (kind, invoice_id, customer_id, method, amount, reference, verification_source,
                               reverses_payment_id, notes, received_by)
  values ('reversal', v_original.invoice_id, v_original.customer_id, v_original.method, -v_original.amount,
          v_original.reference, 'system', v_original.id, p_reason, p_staff_id)
  returning * into v_reversal;

  if v_original.kind = 'invoice_payment' then
    update public.invoices
       set amount_paid = amount_paid - case when v_original.method = 'credit' then 0 else v_original.amount end,
           amount_credited = amount_credited - case when v_original.method = 'credit' then v_original.amount else 0 end,
           balance_due = balance_due + v_original.amount,
           status = public._invoice_status(total,
                      amount_paid - case when v_original.method = 'credit' then 0 else v_original.amount end,
                      amount_credited - case when v_original.method = 'credit' then v_original.amount else 0 end),
           settled_at = null
     where id = v_original.invoice_id;
    if v_original.method = 'credit' then
      perform public._ledger_append(v_original.customer_id, v_original.invoice_id, v_reversal.id, 'reversal',
        0, v_original.amount, 'Reversal of credit on invoice ' || v_invoice.invoice_number || ': ' || p_reason, p_staff_id);
    end if;
  elsif v_original.kind = 'repayment' then
    perform public._ledger_append(v_original.customer_id, null, v_reversal.id, 'reversal',
      v_original.amount, 0, 'Reversal of repayment: ' || p_reason, p_staff_id);
  end if;

  return v_reversal;
end $$;

-- ---------------------------------------------------------------------------
-- ledger_adjustment — owner/manager correction entries.
-- ---------------------------------------------------------------------------
create or replace function public.ledger_adjustment(
  p_customer_id uuid, p_type public.ledger_entry_type, p_amount numeric, p_description text, p_staff_id uuid
) returns public.customer_ledger language plpgsql as $$
begin
  if p_type not in ('adjustment_debit', 'adjustment_credit') then
    raise exception 'VALIDATION: Invalid adjustment type';
  end if;
  if p_amount is null or p_amount <= 0 then
    raise exception 'VALIDATION: Adjustment amount must be positive';
  end if;
  if nullif(trim(coalesce(p_description, '')), '') is null then
    raise exception 'VALIDATION: A description is required';
  end if;
  perform 1 from public.customers where id = p_customer_id for update;
  if not found then raise exception 'NOT_FOUND: Customer not found'; end if;
  return public._ledger_append(p_customer_id, null, null, p_type,
    case when p_type = 'adjustment_debit' then round(p_amount, 2) else 0 end,
    case when p_type = 'adjustment_credit' then round(p_amount, 2) else 0 end,
    p_description, p_staff_id);
end $$;

-- ---------------------------------------------------------------------------
-- cancel_invoice — only when no money / credit is currently applied.
-- ---------------------------------------------------------------------------
create or replace function public.cancel_invoice(p_invoice_id uuid, p_reason text, p_staff_id uuid)
returns public.invoices language plpgsql as $$
declare
  v_invoice public.invoices;
begin
  if nullif(trim(coalesce(p_reason, '')), '') is null then
    raise exception 'VALIDATION: A reason is required to cancel an invoice';
  end if;
  select * into v_invoice from public.invoices where id = p_invoice_id for update;
  if not found then raise exception 'NOT_FOUND: Invoice not found'; end if;
  if v_invoice.status = 'cancelled' then
    raise exception 'INVOICE_CANCELLED: Invoice is already cancelled';
  end if;
  if v_invoice.amount_paid <> 0 or v_invoice.amount_credited <> 0 then
    raise exception 'INVOICE_HAS_PAYMENTS: Reverse all payments before cancelling this invoice';
  end if;
  update public.invoices
     set status = 'cancelled', balance_due = 0, cancelled_at = now(), cancelled_by = p_staff_id, cancel_reason = p_reason
   where id = p_invoice_id returning * into v_invoice;
  if v_invoice.session_id is not null then
    update public.gaming_sessions set status = 'closed' where id = v_invoice.session_id and status = 'billed';
    update public.gaming_equipment set status = 'available'
     where id = v_invoice.equipment_id and status = 'payment_pending'
       and not exists (select 1 from public.gaming_sessions s where s.equipment_id = v_invoice.equipment_id and s.status in ('active', 'ended'));
  end if;
  return v_invoice;
end $$;

-- ---------------------------------------------------------------------------
-- Equipment status changes (manual) and stock adjustments
-- ---------------------------------------------------------------------------
create or replace function public.set_equipment_status(
  p_equipment_id uuid, p_status public.equipment_status, p_note text
) returns public.gaming_equipment language plpgsql as $$
declare
  v_equipment public.gaming_equipment;
begin
  select * into v_equipment from public.gaming_equipment where id = p_equipment_id for update;
  if not found then raise exception 'NOT_FOUND: Equipment not found'; end if;
  if p_status in ('occupied', 'payment_pending') then
    raise exception 'VALIDATION: Status % is controlled by sessions and invoices', p_status;
  end if;
  if v_equipment.status in ('occupied') or exists (
    select 1 from public.gaming_sessions where equipment_id = p_equipment_id and status in ('active', 'ended')) then
    raise exception 'EQUIPMENT_IN_USE: End the running session first';
  end if;
  update public.gaming_equipment
     set status = p_status,
         is_active = case when p_status = 'disabled' then false when v_equipment.status = 'disabled' then true else is_active end,
         maintenance_note = case when p_status = 'maintenance' then p_note else null end
   where id = p_equipment_id returning * into v_equipment;
  return v_equipment;
end $$;

create or replace function public.adjust_stock(
  p_product_id uuid, p_change integer, p_reason text, p_note text, p_staff_id uuid
) returns public.products language plpgsql as $$
declare
  v_product public.products;
begin
  if p_reason not in ('restock', 'adjustment', 'initial') then
    raise exception 'VALIDATION: Invalid stock adjustment reason';
  end if;
  if p_change = 0 then
    raise exception 'VALIDATION: Stock change cannot be zero';
  end if;
  select * into v_product from public.products where id = p_product_id for update;
  if not found then raise exception 'NOT_FOUND: Product not found'; end if;
  if v_product.stock + p_change < 0 then
    raise exception 'INSUFFICIENT_STOCK: Stock cannot go below zero via adjustment';
  end if;
  update public.products set stock = stock + p_change where id = p_product_id returning * into v_product;
  insert into public.inventory_movements (product_id, change, stock_after, reason, note, created_by)
  values (p_product_id, p_change, v_product.stock, p_reason, p_note, p_staff_id);
  return v_product;
end $$;

-- Database clock (single source of truth for live estimates).
create or replace function public.now_utc() returns timestamptz
language sql stable as $$ select now(); $$;
