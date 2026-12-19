-- =====================================================================
-- Mebel CRM — 0006: Telegram bildirishnomalari va hisobotlar
--   * notifications: yuboriladigan xabarlar navbati (outbox).
--     Hodisa bo'lganda trigger navbatga yozadi, server yuboradi.
--     Server ishlamay qolsa ham xabar yo'qolmaydi — keyin yuboriladi.
--   * Mijoz va xodim botga shaxsiy kod bilan ulanadi (t.me/bot?start=c_xxxx / m_xxxx)
--   * Mijozga: buyurtma holati, ishlab chiqarish bosqichi, to'lov cheki
--   * Xodimga: yangi lid, tayyor buyurtma, yangi yetkazish, ertalabki xulosa
--   * report_month: oylik hisobot (chaqiruvchining RLS ruxsatlari bilan)
-- =====================================================================

alter table customers
  add column telegram_link_code text not null unique default encode(extensions.gen_random_bytes(6), 'hex');
alter table members
  add column telegram_chat_id bigint,
  add column telegram_link_code text not null unique default encode(extensions.gen_random_bytes(6), 'hex');

insert into permissions (key, label, grp) values
  ('reports.view', 'Hisobotlarni ko''rish', 'Jamoa');

create table notifications (
  id          bigint generated always as identity primary key,
  company_id  uuid not null references companies(id) on delete cascade,
  chat_id     bigint not null,
  text        text not null,
  kind        text not null,
  ref_id      uuid,
  status      text not null default 'pending' check (status in ('pending', 'sending', 'sent', 'failed')),
  attempts    smallint not null default 0,
  last_error  text,
  created_at  timestamptz not null default now(),
  sent_at     timestamptz
);
create index on notifications (status, created_at) where status in ('pending', 'sending');

-- Faqat server (service role) ishlaydi: siyosat yo'q = foydalanuvchilarga yopiq
alter table notifications enable row level security;

-- ---------------------------------------------------------------------
-- Yordamchilar
-- ---------------------------------------------------------------------
create or replace function _sum(n bigint)
returns text language sql immutable as $$
  select replace(to_char(coalesce(n, 0), 'FM999,999,999,990'), ',', ' ') || ' so''m'
$$;

-- Telegram HTML uchun xavfsiz matn
create or replace function _h(t text)
returns text language sql immutable as $$
  select replace(replace(replace(coalesce(t, ''), '&', '&amp;'), '<', '&lt;'), '>', '&gt;')
$$;

create or replace function _notify(p_company uuid, p_chat bigint, p_text text, p_kind text, p_ref uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_chat is not null then
    insert into notifications (company_id, chat_id, text, kind, ref_id)
    values (p_company, p_chat, p_text, p_kind, p_ref);
  end if;
end $$;

-- Ruxsati bor, botga ulangan barcha xodimlarga
create or replace function _notify_staff(p_company uuid, p_perm text, p_text text, p_kind text, p_ref uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  insert into notifications (company_id, chat_id, text, kind, ref_id)
  select p_company, m.telegram_chat_id, p_text, p_kind, p_ref
  from members m
  where m.company_id = p_company and m.is_active and m.telegram_chat_id is not null
    and (m.role = 'owner' or p_perm = any(m.permissions));
end $$;

revoke execute on function _notify(uuid, bigint, text, text, uuid) from public, anon, authenticated;
revoke execute on function _notify_staff(uuid, text, text, text, uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- Hodisalar
-- ---------------------------------------------------------------------

-- Buyurtma holati → mijozga; "Tayyor" → yetkazishni rejalovchilarga
create or replace function notify_order_status()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  chat bigint;
  co   text;
  msg  text;
begin
  if new.status = old.status then return null; end if;
  select c.telegram_chat_id into chat from customers c where c.id = new.customer_id;
  select name into co from companies where id = new.company_id;

  msg := case new.status
    when 'confirmed'       then format('✅ <b>%s</b> buyurtmangiz qabul qilindi.', new.number)
    when 'sent_to_factory' then format('🏭 <b>%s</b> buyurtmangiz ishlab chiqarishga yuborildi.%s', new.number,
                                  case when new.deadline is not null
                                       then format(E'\nTopshirish sanasi: %s', to_char(new.deadline, 'DD.MM.YYYY')) else '' end)
    when 'ready'           then format(E'🎉 <b>%s</b> buyurtmangiz tayyor! Tez orada yetkazish vaqtini kelishish uchun bog''lanamiz.', new.number)
    when 'delivering'      then format('🚚 <b>%s</b> buyurtmangiz yo''lda.', new.number)
    when 'delivered'       then format('🏠 <b>%s</b> topshirildi. Xaridingiz uchun rahmat!', new.number)
    when 'cancelled'       then format('<b>%s</b> buyurtmangiz bekor qilindi. Savollar bo''lsa, bizga yozing.', new.number)
  end;
  if msg is not null then
    perform _notify(new.company_id, chat, _h(co) || E'\n' || msg, 'order_status', new.id);
  end if;

  if new.status = 'ready' then
    perform _notify_staff(new.company_id, 'deliveries.edit',
      format('📦 <b>%s</b> tayyor — yetkazishni rejalang.', new.number), 'order_ready', new.id);
  end if;
  return null;
end $$;

create trigger notify_order_status
  after update of status on orders
  for each row execute function notify_order_status();

-- Ishlab chiqarish bosqichi → mijozga (rasm emas, faqat matn)
create or replace function notify_stage()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  o    orders;
  chat bigint;
  label text;
begin
  select * into o from orders where id = new.order_id;
  select telegram_chat_id into chat from customers where id = o.customer_id;
  label := case new.stage
    when 'measure' then 'zamer olinmoqda'
    when 'design' then 'chizma tayyorlanmoqda'
    when 'cutting' then 'materiallar kesilmoqda'
    when 'assembly' then 'yig''ilmoqda'
    when 'finishing' then 'pardoz berilmoqda'
    else null end;   -- "tayyor" haqida holat triggeri xabar beradi
  if label is not null then
    perform _notify(new.company_id, chat, format('🔨 <b>%s</b>: %s.', o.number, label), 'stage', o.id);
  end if;
  return null;
end $$;

create trigger notify_stage
  after insert on order_stages
  for each row execute function notify_stage();

-- Mijoz to'lovi → chek
create or replace function notify_payment()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  o    orders;
  chat bigint;
begin
  if new.direction <> 'in' or new.order_id is null or new.kind not in ('advance', 'balance') then
    return null;
  end if;
  select * into o from orders where id = new.order_id;
  select telegram_chat_id into chat from customers where id = o.customer_id;
  perform _notify(new.company_id, chat,
    format(E'💳 <b>%s</b>: %s qabul qilindi.\nQoldiq: %s', o.number, _sum(new.amount),
           _sum(greatest(_customer_debt(o.id), 0))),
    'payment', new.id);
  return null;
end $$;

create trigger notify_payment
  after insert on payments
  for each row execute function notify_payment();

-- Lid biriktirilganda → sotuvchiga
create or replace function notify_lead()
returns trigger language plpgsql security definer set search_path = public as $$
declare chat bigint;
begin
  if new.assigned_to is null then return null; end if;
  if tg_op = 'UPDATE' and new.assigned_to is not distinct from old.assigned_to then return null; end if;
  -- O'zi yaratgan/o'ziga olgan lid haqida xabar shart emas
  if new.assigned_to = current_member_id(new.company_id) then return null; end if;
  select telegram_chat_id into chat from members where id = new.assigned_to and is_active;
  perform _notify(new.company_id, chat,
    format(E'🆕 Yangi lid: <b>%s</b>%s%s', _h(new.full_name),
           case when new.phone is not null then E'\n☎ ' || new.phone else '' end,
           case when new.interest is not null then E'\n' || _h(new.interest) else '' end),
    'lead', new.id);
  return null;
end $$;

create trigger notify_lead
  after insert or update of assigned_to on leads
  for each row execute function notify_lead();

-- Yetkazish rejalanganda → haydovchiga
create or replace function notify_delivery()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  chat bigint;
  o    orders;
  c    customers;
begin
  if new.driver_id is null then return null; end if;
  select telegram_chat_id into chat from members where id = new.driver_id and is_active;
  select * into o from orders where id = new.order_id;
  select * into c from customers where id = o.customer_id;
  perform _notify(new.company_id, chat,
    format(E'🚚 Yangi yetkazish: <b>%s</b>\n🕒 %s\n📍 %s\n☎ %s %s',
           o.number,
           to_char(new.scheduled_at at time zone 'Asia/Tashkent', 'DD.MM HH24:MI'),
           _h(coalesce(o.delivery_address, c.address, 'manzil yo''q')),
           _h(c.full_name), c.phone),
    'delivery', new.id);
  return null;
end $$;

create trigger notify_delivery
  after insert on deliveries
  for each row execute function notify_delivery();

-- ---------------------------------------------------------------------
-- Bot uchun funksiyalar (faqat server / service role)
-- ---------------------------------------------------------------------

-- /start c_xxxx yoki m_xxxx
create or replace function telegram_link(p_code text, p_chat bigint)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  r record;
begin
  if p_code like 'm\_%' then
    update members set telegram_chat_id = p_chat
    where telegram_link_code = substr(p_code, 3) and is_active
    returning full_name, (select name from companies where id = company_id) as company into r;
    if found then
      return jsonb_build_object('kind', 'member', 'name', r.full_name, 'company', r.company);
    end if;
  elsif p_code like 'c\_%' then
    update customers set telegram_chat_id = p_chat
    where telegram_link_code = substr(p_code, 3)
    returning full_name, (select name from companies where id = company_id) as company into r;
    if found then
      return jsonb_build_object('kind', 'customer', 'name', r.full_name, 'company', r.company);
    end if;
  end if;
  return null;
end $$;

-- Mijozning faol buyurtmalari (botdagi "Buyurtmalarim")
create or replace function telegram_customer_status(p_chat bigint)
returns text language plpgsql stable security definer set search_path = public as $$
declare
  out_text text := '';
  r record;
begin
  for r in
    select o.number, o.status, o.deadline, co.name as company,
           (select stage from order_stages s where s.order_id = o.id and s.finished_at is null
             order by started_at desc limit 1) as stage,
           greatest(_customer_debt(o.id), 0) as debt
    from customers c
    join orders o on o.customer_id = c.id
    join companies co on co.id = o.company_id
    where c.telegram_chat_id = p_chat and o.status not in ('draft', 'cancelled', 'closed')
    order by o.created_at desc
    limit 10
  loop
    out_text := out_text || format(E'<b>%s</b> (%s)\nHolat: %s%s%s%s\n\n',
      r.number, _h(r.company),
      case r.status
        when 'confirmed' then 'qabul qilindi'
        when 'sent_to_factory' then 'ishlab chiqarishga yuborildi'
        when 'in_production' then 'ishlab chiqarilmoqda'
        when 'ready' then 'tayyor'
        when 'delivering' then 'yo''lda'
        when 'delivered' then 'topshirildi'
        else r.status::text end,
      case r.stage
        when 'measure' then ' · zamer' when 'design' then ' · chizma' when 'cutting' then ' · kesish'
        when 'assembly' then ' · yig''ish' when 'finishing' then ' · pardoz' else '' end,
      case when r.deadline is not null then E'\nTopshirish: ' || to_char(r.deadline, 'DD.MM.YYYY') else '' end,
      case when r.debt > 0 then E'\nQoldiq: ' || _sum(r.debt) else '' end);
  end loop;
  return nullif(out_text, '');
end $$;

-- Yuborish uchun xabarlarni band qilish (bir vaqtda ikki jarayon bir xabarni yubormasin)
create or replace function claim_notifications(p_limit int default 50)
returns setof notifications language sql security definer set search_path = public as $$
  update notifications n set status = 'sending', attempts = attempts + 1
  where n.id in (
    select id from notifications
    where status = 'pending'
       or (status = 'sending' and created_at < now() - interval '10 minutes' and attempts < 5)
    order by created_at
    limit p_limit
    for update skip locked)
  returning n.*
$$;

create or replace function finish_notification(p_id bigint, p_ok boolean, p_error text default null)
returns void language sql security definer set search_path = public as $$
  update notifications set
    status = case when p_ok then 'sent' when attempts >= 5 then 'failed' else 'pending' end,
    sent_at = case when p_ok then now() end,
    last_error = p_error
  where id = p_id
$$;

-- Ertalabki xulosa (har kuni 09:00): rahbar va koordinatorlarga
create or replace function queue_daily_digest()
returns int language plpgsql security definer set search_path = public as $$
declare
  m record;
  txt text;
  n int := 0;
  late text;
  calls int;
  deliv int;
  debt bigint;
begin
  for m in
    select mb.*, co.name as company from members mb join companies co on co.id = mb.company_id
    where mb.is_active and mb.telegram_chat_id is not null
  loop
    txt := '';
    -- Zavod muddati o'tganlar
    if m.role = 'owner' or 'production.edit' = any(m.permissions) then
      select string_agg(o.number || ' (' || (current_date - o.factory_due) || ' kun)', ', ' order by o.factory_due)
        into late
      from orders o
      where o.company_id = m.company_id and o.status in ('sent_to_factory', 'in_production')
        and o.factory_due < current_date;
      if late is not null then txt := txt || E'⏰ Zavod kechiktirmoqda: ' || late || E'\n'; end if;
    end if;
    -- Bugungi qo'ng'iroqlar
    select count(*) into calls from leads
    where assigned_to = m.id and stage in ('new', 'contacted', 'offer')
      and (next_contact_at at time zone 'Asia/Tashkent')::date <= (now() at time zone 'Asia/Tashkent')::date;
    if calls > 0 then txt := txt || format(E'📞 Bugun bog''lanish kerak: %s ta lid\n', calls); end if;
    -- Bugungi yetkazishlar
    select count(*) into deliv from deliveries d
    where d.company_id = m.company_id and d.status = 'planned'
      and (d.scheduled_at at time zone 'Asia/Tashkent')::date = (now() at time zone 'Asia/Tashkent')::date
      and (m.role = 'owner' or 'deliveries.view_all' = any(m.permissions) or d.driver_id = m.id);
    if deliv > 0 then txt := txt || format(E'🚚 Bugun yetkazish: %s ta\n', deliv); end if;
    -- Topshirilgan, lekin to'lanmagan
    if m.role = 'owner' or 'money.view' = any(m.permissions) then
      select sum(_customer_debt(o.id)) into debt from orders o
      where o.company_id = m.company_id and o.status = 'delivered';
      if coalesce(debt, 0) > 0 then txt := txt || E'💰 Topshirilgan, to''lanmagan: ' || _sum(debt) || E'\n'; end if;
    end if;

    if txt <> '' then
      insert into notifications (company_id, chat_id, text, kind)
      values (m.company_id, m.telegram_chat_id,
              format(E'☀️ <b>Xayrli tong, %s!</b>\n\n', _h(split_part(m.full_name, ' ', 1))) || txt, 'digest');
      n := n + 1;
    end if;
  end loop;
  return n;
end $$;

revoke execute on function telegram_link(text, bigint) from public, anon, authenticated;
revoke execute on function telegram_customer_status(bigint) from public, anon, authenticated;
revoke execute on function claim_notifications(int) from public, anon, authenticated;
revoke execute on function finish_notification(bigint, boolean, text) from public, anon, authenticated;
revoke execute on function queue_daily_digest() from public, anon, authenticated;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function telegram_link(text, bigint), telegram_customer_status(bigint),
      claim_notifications(int), finish_notification(bigint, boolean, text), queue_daily_digest()
      to service_role;
  end if;
end $$;

-- ---------------------------------------------------------------------
-- Oylik hisobot. security invoker: har kim faqat ruxsati yetgan raqamlarni ko'radi
-- (masalan, tannarx ruxsati bo'lmasa foyda bo'sh keladi).
-- ---------------------------------------------------------------------
create or replace function report_month(p_company uuid, p_month date)
returns jsonb language plpgsql stable security invoker set search_path = public as $$
declare
  m_from timestamptz := (date_trunc('month', p_month)::date::text || ' 00:00:00+05')::timestamptz;
  m_to   timestamptz := ((date_trunc('month', p_month) + interval '1 month')::date::text || ' 00:00:00+05')::timestamptz;
begin
  if not has_perm(p_company, 'reports.view') then
    raise exception 'Hisobotni ko''rishga ruxsat yo''q';
  end if;

  return jsonb_build_object(
    'leads_by_source', coalesce((
      select jsonb_agg(x order by x.total desc) from (
        select source, count(*) total,
               count(*) filter (where stage = 'won') won,
               count(*) filter (where stage = 'lost') lost
        from leads where company_id = p_company and created_at >= m_from and created_at < m_to
        group by source) x), '[]'),

    'lost_reasons', coalesce((
      select jsonb_agg(x order by x.count desc) from (
        select lost_reason as reason, count(*) count
        from leads where company_id = p_company and stage = 'lost'
          and updated_at >= m_from and updated_at < m_to
        group by lost_reason) x), '[]'),

    'managers', coalesce((
      select jsonb_agg(x order by x.revenue desc) from (
        select coalesce(m.full_name, '—') as name, count(*) orders, sum(o.sale_total - o.discount) revenue,
               count(*) filter (where o.status not in ('draft', 'cancelled')) confirmed
        from orders o left join members m on m.id = o.manager_id
        where o.company_id = p_company and o.created_at >= m_from and o.created_at < m_to
          and o.status <> 'cancelled'
        group by m.full_name) x), '[]'),

    'cash', (
      select jsonb_build_object(
        'in',  coalesce(sum(case when direction = 'in' and kind <> 'refund' then amount end), 0)
             - coalesce(sum(case when kind = 'refund' then amount end), 0),
        'out', coalesce(sum(case when direction = 'out' then amount end), 0))
      from payments where company_id = p_company and voided_at is null
        and paid_at >= m_from and paid_at < m_to),

    'delivered', (
      select jsonb_build_object(
        'count', count(*),
        'revenue', coalesce(sum(f.revenue), 0),
        'profit', sum(f.profit),
        'missing_cost', count(*) filter (where f.cost_total is null))
      from order_finance f
      where f.company_id = p_company and f.order_id in (
        select order_id from deliveries
        where status = 'delivered' and delivered_at >= m_from and delivered_at < m_to)),

    'factories', coalesce((
      select jsonb_agg(x order by x.done desc) from (
        select f.name, count(*) done,
               round(avg(extract(epoch from r.started_at - s.first_at) / 86400)::numeric, 1) avg_days,
               count(*) filter (where o.factory_due is null
                                   or (r.started_at at time zone 'Asia/Tashkent')::date <= o.factory_due) on_time
        from orders o
        join factories f on f.id = o.factory_id
        join lateral (select min(started_at) first_at from order_stages where order_id = o.id) s on true
        join lateral (select max(started_at) started_at from order_stages where order_id = o.id and stage = 'ready') r on true
        where o.company_id = p_company and r.started_at >= m_from and r.started_at < m_to
        group by f.name) x), '[]')
  );
end $$;
