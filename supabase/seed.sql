-- =============================================================================
-- Seed data: club settings, game categories, initial equipment, F&B catalogue.
-- Prices are starting values only — the owner edits them in Settings.
-- =============================================================================

insert into public.club_settings (id, club_name, address, phone, upi_merchant_name, receipt_header)
values (1, 'Cue & Paddle Club', '123 Main Road, Your City', '+91 90000 00000', 'Cue and Paddle Club', 'Pool • Snooker • Games Lounge')
on conflict (id) do nothing;

insert into public.game_categories (name, slug, color, sort_order) values
  ('Pool',         'pool',         '#10b981', 1),
  ('Snooker',      'snooker',      '#22c55e', 2),
  ('Air Hockey',   'air-hockey',   '#38bdf8', 3),
  ('Foosball',     'foosball',     '#f59e0b', 4),
  ('Table Tennis', 'table-tennis', '#a78bfa', 5)
on conflict (slug) do nothing;

insert into public.gaming_equipment
  (name, category_id, equipment_type, pricing_model, hourly_rate, per_session_rate, minimum_duration, billing_increment, rounding_policy, rate_configuration, sort_order)
select v.name, c.id, v.equipment_type, v.pricing_model::public.pricing_model, v.hourly_rate, v.per_session_rate,
       v.minimum_duration, v.billing_increment, v.rounding_policy::public.rounding_policy, v.rate_configuration::jsonb, v.sort_order
from (values
  ('Pool Table 1',         'pool',         'table',   'hourly',        300, 0,   15, 1,  'up', '{}',                         1),
  ('Pool Table 2',         'pool',         'table',   'hourly',        300, 0,   15, 1,  'up', '{}',                         2),
  ('Snooker Table 1',      'snooker',      'table',   'hourly',        400, 0,   30, 1,  'up', '{}',                         3),
  ('Air Hockey Machine 1', 'air-hockey',   'machine', 'fixed_package', 0,   100, 15, 15, 'up', '{"package_minutes": 15}',    4),
  ('Foosball Table 1',     'foosball',     'table',   'fixed_package', 0,   100, 30, 30, 'up', '{"package_minutes": 30}',    5),
  ('Table Tennis Table 1', 'table-tennis', 'table',   'hourly',        200, 0,   30, 15, 'up', '{}',                         6)
) as v(name, slug, equipment_type, pricing_model, hourly_rate, per_session_rate, minimum_duration, billing_increment, rounding_policy, rate_configuration, sort_order)
join public.game_categories c on c.slug = v.slug
on conflict (name) do nothing;

insert into public.product_categories (name, sort_order) values
  ('Drinks', 1), ('Snacks', 2), ('Food', 3), ('Miscellaneous', 4)
on conflict (name) do nothing;

insert into public.products (name, category_id, price, cost_price, stock, sku)
select v.name, pc.id, v.price, v.cost, v.stock, v.sku
from (values
  ('Soft Drink (300ml)', 'Drinks',        40, 22, 48, 'DRK-001'),
  ('Mineral Water',      'Drinks',        20, 9,  60, 'DRK-002'),
  ('Cold Coffee',        'Drinks',        90, 35, 25, 'DRK-003'),
  ('Potato Chips',       'Snacks',        30, 18, 40, 'SNK-001'),
  ('Nachos with Salsa',  'Snacks',       120, 45, 20, 'SNK-002'),
  ('Veg Sandwich',       'Food',         110, 40, 15, 'FD-001'),
  ('Chicken Burger',     'Food',         160, 70, 15, 'FD-002'),
  ('Cue Chalk',          'Miscellaneous', 30, 12, 30, 'MSC-001')
) as v(name, category, price, cost, stock, sku)
join public.product_categories pc on pc.name = v.category
on conflict (sku) do nothing;
