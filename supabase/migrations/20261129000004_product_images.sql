-- Product photos for the F&B POS.
alter table public.products add column if not exists image_url text
  check (image_url is null or image_url ~ '^https?://');

-- Public bucket for product photos (uploads happen server-side only).
do $$
begin
  if exists (select 1 from information_schema.tables where table_schema = 'storage' and table_name = 'buckets') then
    insert into storage.buckets (id, name, public) values ('product-images', 'product-images', true)
    on conflict (id) do nothing;
  end if;
end $$;
