-- =====================================================================
-- Mebel CRM — 0007: xavfsizlikni kuchaytirish (Supabase advisor tavsiyalari)
--   * Login qilmagan foydalanuvchi (anon) public sxemadagi hech qaysi funksiyani chaqira olmaydi
--   * Trigger funksiyalarini API orqali to'g'ridan-to'g'ri chaqirib bo'lmaydi
--   * Barcha funksiyalarda search_path qotirilgan
--   * notifications jadvalida siyosat yo'qligi ATAYLAB: unga faqat server (service role) kiradi
-- =====================================================================

alter function leads_clear_lost_reason() set search_path = public;
alter function _h(text) set search_path = public;
alter function _sum(bigint) set search_path = public;
alter function touch_updated_at() set search_path = public;
alter function members_check_permissions() set search_path = public;
alter function members_keep_owner() set search_path = public;
alter function order_items_lock() set search_path = public;
alter function try_uuid(text) set search_path = public;
alter function orders_status_guard() set search_path = public;

do $$
declare
  f record;
begin
  for f in
    select p.oid::regprocedure as sig, p.prorettype = 'trigger'::regtype as is_trigger
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
  loop
    execute format('revoke execute on function %s from public', f.sig);
    if exists (select 1 from pg_roles where rolname = 'anon') then
      execute format('revoke execute on function %s from anon', f.sig);
    end if;
    if f.is_trigger then
      execute format('revoke execute on function %s from authenticated', f.sig);
    end if;
  end loop;
end $$;

-- Foydalanuvchilar chaqiradigan funksiyalar (ichida ruxsat tekshiriladi) va RLS yordamchilari
grant execute on function
  current_member_id(uuid), is_member(uuid), has_perm(uuid, text), is_owner(uuid), try_uuid(text),
  create_company(text, text, text), find_by_phone(uuid, text), win_lead(uuid), save_order(jsonb),
  product_cost(uuid), set_production_stage(uuid, production_stage, text, text),
  void_payment(uuid, text), set_delivery_status(uuid, delivery_status, text, text, bigint, payment_method),
  my_deliveries(uuid, date, date), report_month(uuid, date)
to authenticated;
