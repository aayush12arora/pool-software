-- Optional uploaded payment QR (e.g. the club's printed PhonePe / GPay / Paytm
-- merchant QR). qr_mode chooses what customers see on the bill screen:
--   dynamic  = QR generated per bill from upi_id, exact amount pre-filled
--   uploaded = the club's own QR image (customer types the amount)
alter table public.club_settings
  add column if not exists payment_qr_url text check (payment_qr_url is null or payment_qr_url ~ '^https?://'),
  add column if not exists qr_mode text not null default 'dynamic' check (qr_mode in ('dynamic', 'uploaded'));
