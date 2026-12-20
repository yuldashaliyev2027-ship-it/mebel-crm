-- =====================================================================
-- 0021: IBRAT BUSINESS OS — 2-bosqich: 9 bosqichli voronka va buyurtma hayot sikli
--   * lead_open(): ochiq bosqichlar bitta joyda (yangi bosqichlar qo'shilsa ham)
--   * "Buyurtmaga aylandi": lidga buyurtma ochilganda avtomatik (mavjudlari ham)
--   * leads.first_response_at — javob berish tezligi (birinchi qo'ng'iroq/izoh/bosqich)
--   * Buyurtma: Avans olindi (avans kirimi tushganda avtomatik), Sifat nazorati
--     (zavod "Tayyor" desa — bizning xodim tekshiradi), O'rnatilmoqda
--   * Mebel Market sinxronida yangi holatlar eskiga moslab yuboriladi
-- Hech narsa o'chmaydi. Eski holatlar ishlashda davom etadi.
-- =====================================================================

create or replace function lead_open(s lead_stage)
returns boolean language sql immutable parallel safe set search_path = public as $$
  select s not in ('won', 'converted', 'lost')
$$;
grant execute on function lead_open(lead_stage) to authenticated;

drop index if exists leads_next_contact_idx;
create index leads_next_contact_idx on leads (company_id, next_contact_at)
  where stage not in ('won', 'converted', 'lost');

-- ---------------------------------------------------------------------
-- Javob berish tezligi
-- ---------------------------------------------------------------------
alter table leads add column if not exists first_response_at timestamptz;

create or replace function lead_events_first_response()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.kind in ('call', 'note')
     or (new.kind = 'stage' and new.to_stage not in ('new', 'awaiting_contact')) then
    update leads set first_response_at = new.created_at
    where id = new.lead_id and first_response_at is null;
  end if;
  return null;
end $$;
drop trigger if exists lead_events_first_response on lead_events;
create trigger lead_events_first_response after insert on lead_events
  for each row execute function lead_events_first_response();

update leads l set first_response_at = e.first_at
from (select lead_id, min(created_at) first_at from lead_events
      where kind in ('call', 'note') or (kind = 'stage' and to_stage not in ('new', 'awaiting_contact'))
      group by lead_id) e
where e.lead_id = l.id and l.first_response_at is null;

-- ---------------------------------------------------------------------
-- Buyurtmaga aylandi
-- ---------------------------------------------------------------------
create or replace function orders_convert_lead()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.lead_id is not null and new.status <> 'cancelled' and not new.is_test then
    update leads set stage = 'converted' where id = new.lead_id and stage <> 'converted';
  end if;
  return null;
end $$;
drop trigger if exists orders_convert_lead on orders;
create trigger orders_convert_lead after insert or update of lead_id on orders
  for each row execute function orders_convert_lead();

update leads l set stage = 'converted'
where l.stage = 'won'
  and exists (select 1 from orders o where o.lead_id = l.id and o.status <> 'cancelled' and not o.is_test);

-- ---------------------------------------------------------------------
-- Dublikatlar va mijoz ko'rinishi: ochiq bosqichlar lead_open() orqali
-- ---------------------------------------------------------------------
create or replace view lead_duplicates with (security_invoker = true) as
select a.company_id, a.id as lead_id, b.id as other_id, b.full_name as other_name,
       b.stage as other_stage, b.source as other_source, b.assigned_to as other_assigned_to,
       b.created_at as other_created_at
from leads a
join leads b on b.company_id = a.company_id and b.phone_key = a.phone_key and b.id <> a.id
where length(a.phone_key) = 9
  and a.merged_into is null and b.merged_into is null
  and not a.is_test and not b.is_test
  and lead_open(a.stage) and lead_open(b.stage);

create or replace view customer_overview with (security_invoker = true) as
select
  c.id, c.company_id, c.full_name, c.phone, c.phone_key, c.address, c.is_test, c.created_at,
  coalesce(o.orders_count, 0)  as orders_count,
  coalesce(o.revenue, 0)       as revenue,
  o.paid,
  o.debt,
  o.last_order_at,
  coalesce(l.leads_count, 0)   as leads_count,
  l.open_leads,
  l.first_source,
  greatest(c.created_at, o.last_order_at, l.last_lead_at) as last_activity_at
from customers c
left join lateral (
  select count(*)                         as orders_count,
         sum(f.revenue)                   as revenue,
         sum(f.paid_by_customer)          as paid,
         sum(greatest(f.customer_debt, 0)) as debt,
         max(ord.created_at)              as last_order_at
  from orders ord join order_finance f on f.order_id = ord.id
  where ord.customer_id = c.id and ord.status not in ('draft', 'cancelled') and not ord.is_test
) o on true
left join lateral (
  select count(*)                                       as leads_count,
         count(*) filter (where lead_open(ld.stage))    as open_leads,
         (array_agg(ld.source order by ld.created_at))[1] as first_source,
         max(ld.created_at)                             as last_lead_at
  from leads ld
  where ld.customer_id = c.id and ld.merged_into is null
) l on true
where c.merged_into is null;

-- merge_leads: 6 ta ochiq bosqich
create or replace function merge_leads(p_keep uuid, p_drop uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  k   leads;
  d   leads;
  me  uuid;
  ord lead_stage[] := array['new', 'awaiting_contact', 'contacted', 'qualified', 'offer', 'negotiation']::lead_stage[];
begin
  if p_keep = p_drop then raise exception 'Lidni o''zi bilan birlashtirib bo''lmaydi'; end if;
  select * into k from leads where id = p_keep for update;
  select * into d from leads where id = p_drop for update;
  if k.id is null or d.id is null or k.company_id <> d.company_id then
    raise exception 'Lid topilmadi';
  end if;
  me := current_member_id(k.company_id);
  if not has_perm(k.company_id, 'leads.edit')
     or not (has_perm(k.company_id, 'leads.view_all')
             or (k.assigned_to = me and d.assigned_to = me)) then
    raise exception 'Lidlarni birlashtirishga ruxsat yo''q' using errcode = 'insufficient_privilege';
  end if;
  if k.merged_into is not null or d.merged_into is not null then
    raise exception 'Lid allaqachon birlashtirilgan';
  end if;
  if not lead_open(k.stage) or not lead_open(d.stage) then
    raise exception 'Faqat ochiq lidlar birlashtiriladi (tasdiqlangan yoki yo''qotilgan emas)';
  end if;

  update leads set
    phone           = coalesce(k.phone, d.phone),
    interest        = case
                        when d.interest is null or d.interest = k.interest then k.interest
                        when k.interest is null then d.interest
                        else k.interest || E'\n' || d.interest end,
    budget          = coalesce(k.budget, d.budget),
    customer_id     = coalesce(k.customer_id, d.customer_id),
    assigned_to     = coalesce(k.assigned_to, d.assigned_to),
    next_contact_at = case when k.next_contact_at is null then d.next_contact_at
                           when d.next_contact_at is null then k.next_contact_at
                           else least(k.next_contact_at, d.next_contact_at) end,
    external_data   = coalesce(k.external_data, d.external_data),
    first_response_at = least(k.first_response_at, d.first_response_at),
    stage           = case when array_position(ord, d.stage) > array_position(ord, k.stage) then d.stage else k.stage end
  where id = k.id;

  update lead_events set lead_id = k.id where lead_id = d.id;
  update orders set lead_id = k.id where lead_id = d.id;

  insert into lead_events (company_id, lead_id, kind, body, author_id)
  values (k.company_id, k.id, 'merge',
          format('«%s» lidi qo''shildi (%s, %s)', d.full_name, d.source, to_char(d.created_at at time zone 'Asia/Tashkent', 'DD.MM.YYYY')),
          me);

  update leads set stage = 'lost', lost_reason = 'Dublikat', merged_into = k.id, merged_at = now()
  where id = d.id;

  return k.id;
end $$;

-- ---------------------------------------------------------------------
-- Ertalabki xulosa: ochiq lidlar lead_open() bilan, Toshkent sanasi
-- ---------------------------------------------------------------------
create or replace function queue_daily_digest()
returns integer language plpgsql security definer set search_path = public as $$
declare
  m record;
  txt text;
  n int := 0;
  late text;
  calls int;
  deliv int;
  debt bigint;
  qc int;
  today date := (now() at time zone 'Asia/Tashkent')::date;
begin
  for m in
    select mb.*, co.name as company from members mb join companies co on co.id = mb.company_id
    where mb.is_active and mb.telegram_chat_id is not null
  loop
    txt := '';
    if m.role = 'owner' or 'production.edit' = any(m.permissions) then
      select string_agg(o.number || ' (' || (today - o.factory_due) || ' kun)', ', ' order by o.factory_due)
        into late
      from orders o
      where o.company_id = m.company_id and o.status in ('sent_to_factory', 'in_production')
        and o.factory_due < today and not o.is_test;
      if late is not null then txt := txt || E'⏰ Zavod kechiktirmoqda: ' || late || E'\n'; end if;
      select count(*) into qc from orders o
      where o.company_id = m.company_id and o.status = 'quality_check' and not o.is_test;
      if qc > 0 then txt := txt || format(E'🔍 Sifat nazorati kutmoqda: %s ta buyurtma\n', qc); end if;
    end if;
    select count(*) into calls from leads
    where assigned_to = m.id and lead_open(stage) and merged_into is null and not is_test
      and (next_contact_at at time zone 'Asia/Tashkent')::date <= today;
    if calls > 0 then txt := txt || format(E'📞 Bugun bog''lanish kerak: %s ta lid\n', calls); end if;
    select count(*) into deliv from deliveries d
    where d.company_id = m.company_id and d.status = 'planned'
      and (d.scheduled_at at time zone 'Asia/Tashkent')::date = today
      and (m.role = 'owner' or 'deliveries.view_all' = any(m.permissions) or d.driver_id = m.id);
    if deliv > 0 then txt := txt || format(E'🚚 Bugun yetkazish: %s ta\n', deliv); end if;
    if m.role = 'owner' or 'money.view' = any(m.permissions) then
      select sum(_customer_debt(o.id)) into debt from orders o
      where o.company_id = m.company_id and o.status = 'delivered' and not o.is_test;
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

-- ---------------------------------------------------------------------
-- Oylik hisobot: yutilgan = tasdiqlandi + buyurtmaga aylandi; voronka; sotuvchilar
-- ---------------------------------------------------------------------
create or replace function report_month(p_company uuid, p_month date)
returns jsonb language plpgsql stable set search_path = public as $$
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
               count(*) filter (where stage in ('won', 'converted')) won,
               count(*) filter (where stage = 'lost') lost
        from leads where company_id = p_company and created_at >= m_from and created_at < m_to
          and not is_test and merged_into is null
        group by source) x), '[]'),

    'funnel', coalesce((
      select jsonb_object_agg(stage, n) from (
        select stage, count(*) n from leads
        where company_id = p_company and created_at >= m_from and created_at < m_to
          and not is_test and merged_into is null
        group by stage) x), '{}'),

    'sales_team', coalesce((
      select jsonb_agg(x order by x.converted desc, x.leads desc) from (
        select coalesce(mb.full_name, 'Biriktirilmagan') as name,
               count(*) leads,
               count(*) filter (where l.stage in ('won', 'converted')) converted,
               count(*) filter (where l.stage = 'lost') lost,
               count(*) filter (where l.first_response_at is not null) responded,
               round((percentile_cont(0.5) within group (
                 order by extract(epoch from l.first_response_at - l.created_at) / 60))::numeric, 0) median_response_min
        from leads l left join members mb on mb.id = l.assigned_to
        where l.company_id = p_company and l.created_at >= m_from and l.created_at < m_to
          and not l.is_test and l.merged_into is null
        group by mb.full_name) x), '[]'),

    'lost_reasons', coalesce((
      select jsonb_agg(x order by x.count desc) from (
        select lost_reason as reason, count(*) count
        from leads where company_id = p_company and stage = 'lost' and merged_into is null
          and updated_at >= m_from and updated_at < m_to
        group by lost_reason) x), '[]'),

    'managers', coalesce((
      select jsonb_agg(x order by x.revenue desc) from (
        select coalesce(m.full_name, '—') as name, count(*) orders, sum(o.sale_total - o.discount) revenue,
               count(*) filter (where o.status not in ('draft', 'cancelled')) confirmed
        from orders o left join members m on m.id = o.manager_id
        where o.company_id = p_company and o.created_at >= m_from and o.created_at < m_to
          and o.status <> 'cancelled' and not o.is_test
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
      where f.company_id = p_company and not f.is_test and f.order_id in (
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

create or replace function dashboard_data(p_company uuid)
returns jsonb
language plpgsql stable security invoker set search_path = public as $$
declare
  tz        text := 'Asia/Tashkent';
  today     date := (now() at time zone tz)::date;
  m0        timestamptz := (date_trunc('month', today)::timestamp) at time zone tz;   -- shu oy boshi
  m1        timestamptz := (date_trunc('month', today - interval '1 month')::timestamp) at time zone tz;
  same_day  timestamptz := m1 + (now() - m0);                                         -- o'tgan oy shu kunigacha
  y0        timestamptz := (date_trunc('month', today - interval '11 months')::timestamp) at time zone tz;
  d90       timestamptz := now() - interval '90 days';
  money     boolean := has_perm(p_company, 'money.view');
  costs     boolean := has_perm(p_company, 'costs.view');
  res       jsonb;
  v_profit       numeric;
  v_profit_prev  numeric;
  v_missing      int;
  v_expenses     numeric;
begin
  if not has_perm(p_company, 'reports.view') then
    raise exception 'Ruxsat yo''q';
  end if;

  -- Yalpi foyda: faqat TOPSHIRILGAN (daromad tan olingan) va tannarxi to'liq buyurtmalar
  if costs then
    select coalesce(sum(f.profit) filter (where f.delivered_at >= m0), 0),
           coalesce(sum(f.profit) filter (where f.delivered_at >= m1 and f.delivered_at < same_day), 0),
           count(*) filter (where f.delivered_at >= m0 and f.profit is null)
      into v_profit, v_profit_prev, v_missing
    from order_finance f
    where f.company_id = p_company and f.recognized and not f.is_test and f.delivered_at >= m1;
  end if;
  -- Operatsion xarajatlar: buyurtmaga bog'lanmagan chiqimlar (ijara, maosh, reklama...)
  if money then
    select coalesce(sum(amount), 0) into v_expenses from payments
    where company_id = p_company and direction = 'out' and order_id is null
      and voided_at is null and paid_at >= m0;
  end if;

  with
  pay as (
    select date_trunc('month', paid_at at time zone tz) as m, paid_at,
           case when kind = 'refund' then -amount else amount end as amt
    from payments
    where company_id = p_company and direction = 'in' and voided_at is null and paid_at >= y0 and money
  ),
  ord as (
    select o.*, (o.sale_total - o.discount) as rev,
           date_trunc('month', o.created_at at time zone tz) as m
    from orders o
    where o.company_id = p_company and o.status not in ('draft', 'cancelled') and not o.is_test
  ),
  lds as (
    select l.*, date_trunc('month', l.created_at at time zone tz) as m
    from leads l where l.company_id = p_company and l.created_at >= y0 and not l.is_test and l.merged_into is null
  ),
  months as (
    select generate_series(date_trunc('month', today - interval '11 months'), date_trunc('month', today::timestamp), interval '1 month') as m
  ),
  item_rev as (
    select oi.title, p.category, oi.qty, oi.qty * oi.sale_price as rev, o.created_at
    from order_items oi
    join ord o on o.id = oi.order_id
    left join products p on p.id = oi.product_id
    where o.created_at >= d90
  )
  select jsonb_build_object(
    'today', today,
    'money', money,
    'costs', costs,
    'target', (select monthly_target from companies where id = p_company),

    'kpi', jsonb_build_object(
      'revenue',      case when money then (select coalesce(sum(amt), 0) from pay where paid_at >= m0) end,
      'revenue_prev', case when money then (select coalesce(sum(amt), 0) from pay where paid_at >= m1 and paid_at < same_day) end,
      'sales',        (select coalesce(sum(rev), 0) from ord where created_at >= m0),
      'sales_prev',   (select coalesce(sum(rev), 0) from ord where created_at >= m1 and created_at < same_day),
      'orders',       (select count(*) from ord where created_at >= m0),
      'orders_prev',  (select count(*) from ord where created_at >= m1 and created_at < same_day),
      'leads',        (select count(*) from lds where created_at >= m0),
      'leads_prev',   (select count(*) from lds where created_at >= m1 and created_at < same_day),
      'won',          (select count(*) from lds where created_at >= m0 and stage in ('won', 'converted')),
      'won_prev',     (select count(*) from lds where created_at >= m1 and created_at < same_day and stage in ('won', 'converted')),
      'active',       (select count(*) from ord where status not in ('delivered', 'closed')),
      'debt',         case when money then (select coalesce(sum(greatest(customer_debt, 0)), 0) from order_finance
                                            where company_id = p_company and status not in ('draft', 'cancelled')
                                              and not is_test) end,
      -- yalpi foyda (oy) = topshirilgan buyurtmalar: daromad − tannarx − yetkazish
      'profit',       case when costs then v_profit end,
      'profit_prev',  case when costs then v_profit_prev end,
      'profit_missing', case when costs then v_missing end,
      'expenses',     case when money then v_expenses end,
      -- sof foyda faqat tannarx to'liq bo'lsa; aks holda NULL ("ishonchsiz")
      'net_profit',   case when costs and money and v_missing = 0 then v_profit - v_expenses end,
      'pipeline_profit', case when costs then (select coalesce(sum(f.profit), 0) from order_finance f
                                            where f.company_id = p_company and not f.recognized and not f.is_test
                                              and f.status not in ('draft', 'cancelled')) end,
      'cost_missing_orders', case when costs then (select count(*) from order_finance f
                                            where f.company_id = p_company and not f.is_test and f.cost_missing > 0
                                              and f.status not in ('draft', 'cancelled')) end,
      'advance_unconfirmed', case when money then (select coalesce(sum(advance_unconfirmed), 0) from order_finance
                                            where company_id = p_company and not is_test
                                              and status not in ('cancelled')) end,
      'advance_unconfirmed_n', case when money then (select count(*) from order_finance
                                            where company_id = p_company and not is_test and advance_unconfirmed > 0
                                              and status not in ('cancelled')) end
    ),

    'monthly', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'm', to_char(mm.m, 'YYYY-MM'),
        'revenue', case when money then (select coalesce(sum(amt), 0) from pay where pay.m = mm.m) end,
        'sales',   (select coalesce(sum(rev), 0) from ord where ord.m = mm.m),
        'leads',   (select count(*) from lds where lds.m = mm.m),
        'won',     (select count(*) from lds where lds.m = mm.m and stage in ('won', 'converted'))
      ) order by mm.m), '[]')
      from months mm
    ),

    'sources', (
      select coalesce(jsonb_agg(x order by (x->>'total')::int desc), '[]') from (
        select jsonb_build_object('source', source, 'total', count(*),
                                  'won', count(*) filter (where stage in ('won', 'converted'))) x
        from lds where created_at >= d90 group by source
      ) s
    ),

    'statuses', (
      select coalesce(jsonb_object_agg(status, n), '{}') from (
        select status, count(*) n from ord where status not in ('closed') group by status
      ) s
    ),

    'categories', (
      select coalesce(jsonb_agg(x order by (x->>'rev')::bigint desc), '[]') from (
        select jsonb_build_object('category', coalesce(category, 'Boshqa'), 'rev', sum(rev), 'qty', sum(qty)) x
        from item_rev group by coalesce(category, 'Boshqa')
      ) s
    ),

    'products', (
      select coalesce(jsonb_agg(x), '[]') from (
        select jsonb_build_object('title', title, 'qty', sum(qty), 'rev', sum(rev)) x
        from item_rev group by title order by sum(rev) desc limit 6
      ) s
    ),

    'managers', (
      select coalesce(jsonb_agg(x order by (x->>'sales')::bigint desc), '[]') from (
        select jsonb_build_object('name', coalesce(m.full_name, '—'), 'orders', count(*), 'sales', sum(o.rev)) x
        from ord o left join members m on m.id = o.manager_id
        where o.created_at >= m0
        group by m.full_name
      ) s
    ),

    'factories', (
      select coalesce(jsonb_agg(x order by (x->>'active')::int desc), '[]') from (
        select jsonb_build_object('name', f.name, 'active', count(*),
          'late', count(*) filter (where o.factory_due < today and o.status in ('sent_to_factory', 'in_production'))) x
        from ord o join factories f on f.id = o.factory_id
        where o.status in ('sent_to_factory', 'in_production', 'ready')
        group by f.name limit 6
      ) s
    ),

    'alerts', jsonb_build_object(
      'overdue',       (select count(*) from ord where deadline < today and status not in ('delivered', 'closed')),
      'due_soon',      (select count(*) from ord where deadline between today and today + 3 and status not in ('delivered', 'closed')),
      'factory_late',  (select count(*) from ord where factory_due < today and status in ('sent_to_factory', 'in_production')),
      'factory_after_deadline', (select count(*) from ord where factory_due > deadline
                                   and status in ('sent_to_factory', 'in_production')),
      'no_deadline',   (select count(*) from ord where deadline is null and status not in ('delivered', 'closed')),
      'calls_today',   (select count(*) from leads where company_id = p_company and not is_test and merged_into is null and lead_open(stage)
                                                       and next_contact_at < (today + 1)::timestamp at time zone tz),
      'unassigned',    (select count(*) from leads where company_id = p_company and not is_test and merged_into is null and stage in ('new', 'awaiting_contact') and assigned_to is null),
      'debtors',       case when money then (select count(*) from debtors where company_id = p_company
                                               and status in ('delivered', 'closed')) end,
      'deliveries_today', (select count(*) from deliveries d where d.company_id = p_company and d.status = 'planned'
                             and (d.scheduled_at at time zone tz)::date = today)
    )
  ) into res;

  return res;
end $$;

revoke execute on function dashboard_data(uuid) from public, anon;
grant execute on function dashboard_data(uuid) to authenticated;
-- =====================================================================
-- Buyurtma hayot sikli
-- =====================================================================
create or replace function orders_status_guard()
returns trigger language plpgsql set search_path = public as $$
declare
  allowed order_status[];
begin
  if new.status = old.status then return new; end if;

  allowed := case old.status
    when 'draft'           then array['confirmed', 'cancelled']
    when 'confirmed'       then array['draft', 'advance_paid', 'sent_to_factory', 'cancelled']
    when 'advance_paid'    then array['confirmed', 'sent_to_factory', 'cancelled']
    when 'sent_to_factory' then array['confirmed', 'advance_paid', 'in_production', 'cancelled']
    when 'in_production'   then array['quality_check', 'ready', 'cancelled']
    when 'quality_check'   then array['in_production', 'ready', 'cancelled']
    when 'ready'           then array['in_production', 'quality_check', 'delivering', 'delivered']
    when 'delivering'      then array['ready', 'installing', 'delivered']
    when 'installing'      then array['delivering', 'delivered']
    when 'delivered'       then array['closed']
    when 'closed'          then array['delivered']
    when 'cancelled'       then array['draft']
  end::order_status[];

  if not new.status = any(allowed) then
    raise exception 'Buyurtmani "%" holatidan "%" holatiga o''tkazib bo''lmaydi', old.status, new.status;
  end if;

  if new.status = 'confirmed' and not exists (select 1 from order_items where order_id = new.id) then
    raise exception 'Buyurtmada kamida bitta mahsulot bo''lishi kerak';
  end if;
  if new.status = 'sent_to_factory' and new.factory_id is null then
    raise exception 'Zavodga yuborishdan oldin zavodni tanlang';
  end if;
  return new;
end $$;

-- Tarkib zavodga yuborilguncha o'zgaradi (avans olingandan keyin ham)
create or replace function order_items_lock()
returns trigger language plpgsql set search_path = public as $$
declare st order_status;
begin
  select status into st from orders where id = coalesce(new.order_id, old.order_id);
  if st is not null and st not in ('draft', 'confirmed', 'advance_paid') then
    raise exception 'Zavodga yuborilgan buyurtma tarkibini o''zgartirib bo''lmaydi. Avval "Tasdiqlangan"ga qaytaring.';
  end if;
  return coalesce(new, old);
end $$;

-- Avans kirimi tushdi → "Avans olindi"
create or replace function payments_mark_advance()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.order_id is not null and new.direction = 'in' and new.kind = 'advance' and new.voided_at is null then
    update orders set status = 'advance_paid' where id = new.order_id and status = 'confirmed';
  end if;
  return null;
end $$;
drop trigger if exists payments_mark_advance on payments;
create trigger payments_mark_advance after insert on payments
  for each row execute function payments_mark_advance();

-- Zavod "Tayyor" desa → Sifat nazorati (xodim tekshirib "Tayyor" qiladi)
create or replace function _apply_stage(p_order uuid, p_stage production_stage, p_note text, p_photo text, p_member uuid, p_by_factory boolean)
returns void language plpgsql security definer set search_path = public as $$
declare
  o    orders;
  cur  order_stages;
begin
  select * into o from orders where id = p_order for update;
  if not found then raise exception 'Buyurtma topilmadi'; end if;
  if o.status not in ('sent_to_factory', 'in_production', 'quality_check', 'ready') then
    raise exception 'Bosqichni faqat zavodga yuborilgan buyurtmada o''zgartirish mumkin';
  end if;

  select * into cur from order_stages
  where order_id = p_order and finished_at is null
  order by started_at desc limit 1;

  if found and cur.stage = p_stage then
    update order_stages set
      note   = case when nullif(trim(p_note), '') is null then note
                    else coalesce(note || E'\n', '') || trim(p_note) end,
      photos = case when p_photo is null then photos else photos || p_photo end
    where id = cur.id;
    return;
  end if;

  update order_stages set finished_at = now()
  where order_id = p_order and finished_at is null;

  insert into order_stages (company_id, order_id, stage, changed_by, changed_by_factory, note, photos)
  values (o.company_id, p_order, p_stage, p_member, p_by_factory,
          nullif(trim(p_note), ''), case when p_photo is null then '{}' else array[p_photo] end);

  if p_stage = 'ready' then
    if o.status = 'sent_to_factory' then
      update orders set status = 'in_production' where id = p_order;
    end if;
    if o.status in ('sent_to_factory', 'in_production') then
      update orders set status = 'quality_check' where id = p_order;
    end if;
  elsif o.status in ('sent_to_factory', 'quality_check', 'ready') then
    update orders set status = 'in_production' where id = p_order;
  end if;
end $$;

create or replace view production_board with (security_invoker = true) as
select o.id, o.company_id, o.number, o.status, o.deadline, o.factory_due, o.factory_id, o.manager_id,
       f.name as factory_name,
       s.stage as current_stage,
       s.started_at as stage_started_at,
       (current_date - (s.started_at at time zone 'Asia/Tashkent')::date) as days_in_stage,
       (o.factory_due - current_date) as factory_days_left,
       (o.deadline - current_date) as deadline_days_left,
       (select string_agg(i.title || case when i.qty > 1 then ' ×' || i.qty else '' end, ', ' order by i.title)
          from order_items i where i.order_id = o.id) as items_summary
from orders o
left join factories f on f.id = o.factory_id
left join lateral (
  select order_stages.stage, order_stages.started_at from order_stages
  where order_stages.order_id = o.id and order_stages.finished_at is null
  order by order_stages.started_at desc limit 1) s on true
where o.status in ('sent_to_factory', 'in_production', 'quality_check', 'ready');


-- Zavod portali: sifat nazoratidagi buyurtmalar ham ko'rinadi (tuzatish kerak bo'lsa)
create or replace function portal_orders(p_token text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare f factories;
begin
  f := _portal_factory(p_token);
  return jsonb_build_object(
    'factory', jsonb_build_object('id', f.id, 'name', f.name),
    'company', (select jsonb_build_object('name', c.name, 'phone', c.phone) from companies c where c.id = f.company_id),
    'orders', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', o.id,
        'number', o.number,
        'status', o.status,
        'factory_due', o.factory_due,
        'current_stage', s.stage,
        'stage_started_at', s.started_at,
        'items', (
          select coalesce(jsonb_agg(jsonb_build_object(
            'title', i.title, 'width_mm', i.width_mm, 'height_mm', i.height_mm, 'depth_mm', i.depth_mm,
            'material', i.material, 'color', i.color, 'qty', i.qty, 'notes', i.notes,
            'sketch_url', i.sketch_url) order by i.title), '[]'::jsonb)
          from order_items i where i.order_id = o.id),
        'history', (
          select coalesce(jsonb_agg(jsonb_build_object(
            'stage', h.stage, 'started_at', h.started_at, 'note', h.note, 'photos', h.photos,
            'by_factory', h.changed_by_factory) order by h.started_at desc), '[]'::jsonb)
          from order_stages h where h.order_id = o.id)
      ) order by o.factory_due nulls last, o.number)
      from orders o
      left join lateral (
        select stage, started_at from order_stages
        where order_id = o.id and finished_at is null
        order by started_at desc limit 1
      ) s on true
      where o.factory_id = f.id and o.status in ('sent_to_factory', 'in_production', 'quality_check', 'ready')
    ), '[]'::jsonb)
  );
end $$;

-- Mijozga Telegram xabarlari (yangi holatlar bilan)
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
    when 'advance_paid'    then format('💳 <b>%s</b> buyurtmangiz uchun avans qabul qilindi. Rahmat!', new.number)
    when 'sent_to_factory' then format('🏭 <b>%s</b> buyurtmangiz ishlab chiqarishga yuborildi.%s', new.number,
                                  case when new.deadline is not null
                                       then format(E'\nTopshirish sanasi: %s', to_char(new.deadline, 'DD.MM.YYYY')) else '' end)
    when 'ready'           then format(E'🎉 <b>%s</b> buyurtmangiz tayyor va sifat nazoratidan o''tdi! Tez orada yetkazish vaqtini kelishish uchun bog''lanamiz.', new.number)
    when 'delivering'      then format('🚚 <b>%s</b> buyurtmangiz yo''lda.', new.number)
    when 'installing'      then format('🔧 <b>%s</b> buyurtmangiz o''rnatilmoqda.', new.number)
    when 'delivered'       then format('🏠 <b>%s</b> topshirildi. Xaridingiz uchun rahmat!', new.number)
    when 'cancelled'       then format('<b>%s</b> buyurtmangiz bekor qilindi. Savollar bo''lsa, bizga yozing.', new.number)
  end;
  if msg is not null then
    perform _notify(new.company_id, chat, _h(co) || E'\n' || msg, 'order_status', new.id);
  end if;

  if new.status = 'quality_check' then
    perform _notify_staff(new.company_id, 'production.edit',
      format('🔍 <b>%s</b> zavodda tayyor — sifat nazoratidan o''tkazing.', new.number), 'order_qc', new.id);
  end if;
  if new.status = 'ready' then
    perform _notify_staff(new.company_id, 'deliveries.edit',
      format('📦 <b>%s</b> tayyor — yetkazishni rejalang.', new.number), 'order_ready', new.id);
  end if;
  return null;
end $$;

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
        when 'advance_paid' then 'avans qabul qilindi'
        when 'sent_to_factory' then 'ishlab chiqarishga yuborildi'
        when 'in_production' then 'ishlab chiqarilmoqda'
        when 'quality_check' then 'sifat nazoratida'
        when 'ready' then 'tayyor'
        when 'delivering' then 'yo''lda'
        when 'installing' then 'o''rnatilmoqda'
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

-- Yetkazish: o'rnatish bosqichidan ham topshiriladi
create or replace function set_delivery_status(p_delivery uuid, p_status delivery_status, p_note text default null,
  p_photo text default null, p_collected bigint default 0, p_method payment_method default 'cash')
returns void language plpgsql security definer set search_path = public as $$
declare
  d   deliveries;
  me  uuid;
  ost order_status;
begin
  select * into d from deliveries where id = p_delivery for update;
  if not found then raise exception 'Yetkazish topilmadi'; end if;
  me := current_member_id(d.company_id);
  if me is null or not (has_perm(d.company_id, 'deliveries.edit') or d.driver_id = me) then
    raise exception 'Bu yetkazishni o''zgartirishga ruxsat yo''q';
  end if;

  if not (
       (d.status = 'planned'    and p_status in ('on_the_way', 'delivered', 'failed'))
    or (d.status = 'on_the_way' and p_status in ('delivered', 'failed'))
  ) then
    raise exception 'Yetkazishni "%"dan "%"ga o''tkazib bo''lmaydi', d.status, p_status;
  end if;

  select status into ost from orders where id = d.order_id;

  if p_status = 'on_the_way' then
    update deliveries set status = 'on_the_way', started_at = now() where id = d.id;
    if ost = 'ready' then update orders set status = 'delivering' where id = d.order_id; end if;

  elsif p_status = 'delivered' then
    if p_photo is null then
      raise exception 'Topshirish rasmini yuklang (mebel o''rnatilgan joyda)';
    end if;
    if coalesce(p_collected, 0) < 0 then raise exception 'Summa noto''g''ri'; end if;
    update deliveries set status = 'delivered', delivered_at = now(),
           started_at = coalesce(started_at, now()), handover_photo_url = p_photo,
           collected_amount = coalesce(p_collected, 0),
           note = coalesce(nullif(trim(p_note), ''), note)
    where id = d.id;
    if ost in ('ready', 'delivering', 'installing') then
      update orders set status = 'delivered' where id = d.order_id;
    end if;
    if coalesce(p_collected, 0) > 0 then
      insert into payments (company_id, order_id, direction, kind, amount, method, note, created_by)
      values (d.company_id, d.order_id, 'in', 'balance', p_collected, coalesce(p_method, 'cash'),
              'Yetkazishda olindi', me);
    end if;
    perform _try_close_order(d.order_id);

  elsif p_status = 'failed' then
    if length(trim(coalesce(p_note, ''))) < 3 then
      raise exception 'Nega topshirilmaganini yozing';
    end if;
    update deliveries set status = 'failed', failed_reason = trim(p_note) where id = d.id;
    if ost in ('delivering', 'installing') then update orders set status = 'ready' where id = d.order_id; end if;
  end if;
end $$;

-- Mebel Market faqat eski holatlarni biladi: yangilari eng yaqiniga moslanadi
create or replace function _zm_status(s order_status)
returns text language sql immutable set search_path = public as $$
  select case s
    when 'advance_paid'  then 'confirmed'
    when 'quality_check' then 'in_production'
    when 'installing'    then 'delivering'
    else s::text end
$$;

create or replace function orders_sync_zm()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  cfg   zm_sync;
  v_ext text;
begin
  if new.status is not distinct from old.status or new.lead_id is null
     or _zm_status(new.status) = _zm_status(old.status) then
    return new;
  end if;
  select external_id into v_ext from leads where id = new.lead_id;
  if v_ext is null or v_ext !~ '^ZM-[0-9]+$' then
    return new;
  end if;
  select * into cfg from zm_sync where company_id = new.company_id and is_active;
  if not found then return new; end if;

  perform net.http_post(
    url     := cfg.rpc_url,
    body    := jsonb_build_object(
                 'p_secret', cfg.secret,
                 'p_order_number', substr(v_ext, 4)::bigint,
                 'p_status', _zm_status(new.status),
                 'p_note', 'Ibrat CRM: ' || new.number),
    headers := jsonb_build_object(
                 'Content-Type', 'application/json',
                 'apikey', cfg.apikey,
                 'Authorization', 'Bearer ' || cfg.apikey)
  );
  update zm_sync set last_sent_at = now() where company_id = new.company_id;
  return new;
exception when others then
  raise warning 'zm sync failed: %', sqlerrm;
  return new;
end $$;
