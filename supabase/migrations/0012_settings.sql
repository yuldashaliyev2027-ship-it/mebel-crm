-- =====================================================================
-- 0012: Kompaniya sozlamalari
--   * address, settings (jsonb: product_categories, lost_reasons)
--   * egasi faqat ruxsat etilgan ustunlarni o'zgartira oladi
--     (plan, trial_ends_at, order_counter — himoyalangan)
-- =====================================================================

alter table companies add column if not exists address text;
alter table companies add column if not exists settings jsonb not null default '{}'::jsonb;

alter table companies drop constraint if exists companies_order_prefix_check;
alter table companies add constraint companies_order_prefix_check
  check (order_prefix ~ '^[A-Z0-9]{1,6}$');

alter table companies drop constraint if exists companies_settings_check;
alter table companies add constraint companies_settings_check
  check (jsonb_typeof(settings) = 'object' and pg_column_size(settings) < 20000);

revoke update on companies from authenticated;
grant update (name, phone, address, order_prefix, monthly_target, settings) on companies to authenticated;
