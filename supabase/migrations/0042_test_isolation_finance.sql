-- =====================================================================
-- 0042 — TEST va REAL ma'lumotlarni moliyada ajratish (QA audit P0-01, P0-02, P0-03)
--
--  * payments.is_test — to'lov TEST kontekstini SERVER belgilaydi: buyurtmaga bog'liq
--    to'lov buyurtmaning is_test qiymatini oladi (mijoz/front yuborgan qiymat e'tiborsiz).
--    Buyurtmasiz xarajat — kirituvchi aniq belgilaydi (standart: real).
--  * Lid → mijoz → buyurtma → to'lov zanjirida TEST belgisi yo'qolmaydi;
--    TEST va REAL yozuvlarni bir-biriga bog'lash bloklanadi.
--  * cash_totals / crm_period_metrics — yagona, qatorlar limitisiz (SQL aggregate),
--    yarim ochiq oraliq [kun 00:00 +05, keyingi kun 00:00 +05) bilan hisob.
--  * CRM oylik hisobot (report_month) va dashboard_data — TEST to'lovlarsiz.
--  * Moliya funksiyalari (0023, faza-3 branch) — jadval mavjud bo'lsa TEST filtri bilan
--    qayta yaratiladi. 0023 keyinroq qo'llansa: select _fin_test_isolation_patch();
--
-- Mavjud real yozuvlar o'zgarmaydi. Yagona tarixiy moslashtirish: TEST buyurtmaga
-- bog'langan to'lovlar TEST deb belgilanadi (buyurtma allaqachon TEST). Prod'da 0 ta.
-- Rollback: supabase/rollback/0042_down.sql
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. payments.is_test
-- ---------------------------------------------------------------------
alter table payments add column if not exists is_test boolean not null default false;
create index if not exists payments_company_test_paid_idx on payments (company_id, is_test, paid_at) where voided_at is null;

update payments p set is_test = true
from orders o where o.id = p.order_id and o.is_test and not p.is_test;

create or replace function payments_test_context()
returns trigger language plpgsql set search_path = public as $$
declare o_test boolean;
begin
  if new.order_id is not null then
    select is_test into o_test from orders where id = new.order_id;
    if tg_op = 'INSERT' or new.order_id is distinct from old.order_id then
      new.is_test := coalesce(o_test, false);   -- server haqiqati: buyurtmadan
    end if;
  end if;
  if tg_op = 'UPDATE' and new.is_test is distinct from old.is_test
     and coalesce(current_setting('app.test_cascade', true), '') <> 'on' then
    raise exception 'To''lovning TEST belgisini o''zgartirib bo''lmaydi';
  end if;
  return new;
end $$;
drop trigger if exists payments_test_context on payments;
create trigger payments_test_context before insert or update on payments
  for each row execute function payments_test_context();

-- ---------------------------------------------------------------------
-- 2. Lid → mijoz → buyurtma: TEST belgisi saqlanadi, aralash bog'lanish bloklanadi
-- ---------------------------------------------------------------------
create or replace function leads_test_link_guard()
returns trigger language plpgsql set search_path = public as $$
declare c_test boolean;
begin
  if new.customer_id is not null and (tg_op = 'INSERT' or new.customer_id is distinct from old.customer_id) then
    select is_test into c_test from customers where id = new.customer_id;
    if c_test is distinct from new.is_test then
      raise exception 'TEST va real yozuvlarni bog''lab bo''lmaydi: lid (%) va mijoz (%)',
        case when new.is_test then 'TEST' else 'real' end, case when c_test then 'TEST' else 'real' end;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists leads_test_link_guard on leads;
create trigger leads_test_link_guard before insert or update of customer_id, is_test on leads
  for each row execute function leads_test_link_guard();

-- 0019 leads_link_customer: raqam bo'yicha avtomatik bog'lash endi faqat SHU kontekstda.
-- Avval TEST lid real mijozning raqami bilan kelsa, real kartaga ulanardi.
create or replace function leads_link_customer()
returns trigger language plpgsql security definer set search_path = public as $$
declare target uuid;
begin
  if new.customer_id is not null then
    select coalesce(c.merged_into, c.id) into target from customers c where c.id = new.customer_id;
    new.customer_id := coalesce(target, new.customer_id);
  elsif length(right(regexp_replace(coalesce(new.phone, ''), '\D', '', 'g'), 9)) = 9 then
    select c.id into new.customer_id from customers c
    where c.company_id = new.company_id and c.merged_into is null
      and c.is_test = coalesce(new.is_test, false)
      and c.phone_key = right(regexp_replace(new.phone, '\D', '', 'g'), 9)
    limit 1;
  end if;
  return new;
end $$;

create or replace function orders_test_context()
returns trigger language plpgsql set search_path = public as $$
declare c_test boolean; l_test boolean;
begin
  select is_test into c_test from customers where id = new.customer_id;
  if new.lead_id is not null then
    select is_test into l_test from leads where id = new.lead_id;
    if l_test is distinct from c_test then
      raise exception 'TEST va real yozuvlarni bog''lab bo''lmaydi: lid va mijoz konteksti har xil';
    end if;
  end if;
  if tg_op = 'INSERT' then
    -- TEST mijoz/lid → buyurtma albatta TEST (front qiymati bu yerda pasaytira olmaydi)
    new.is_test := coalesce(new.is_test, false) or coalesce(c_test, false);
  elsif new.customer_id is distinct from old.customer_id or new.lead_id is distinct from old.lead_id then
    if coalesce(c_test, false) and not new.is_test then
      raise exception 'Real buyurtmani TEST mijozga ko''chirib bo''lmaydi';
    end if;
  end if;
  if tg_op = 'UPDATE' and new.is_test is distinct from old.is_test then
    if coalesce(c_test, false) and not new.is_test then
      raise exception 'TEST mijozning buyurtmasini real qilib bo''lmaydi';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists orders_test_context on orders;
create trigger orders_test_context before insert or update of customer_id, lead_id, is_test on orders
  for each row execute function orders_test_context();

-- Buyurtma TEST/real holati o'zgarsa — uning to'lovlari ham (ichki kaskad, yagona yo'l)
create or replace function orders_test_cascade()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.is_test is distinct from old.is_test then
    perform set_config('app.test_cascade', 'on', true);
    update payments set is_test = new.is_test where order_id = new.id;
    perform set_config('app.test_cascade', 'off', true);
  end if;
  return new;
end $$;
drop trigger if exists orders_test_cascade on orders;
create trigger orders_test_cascade after update of is_test on orders
  for each row execute function orders_test_cascade();

-- Lidni yutish: mijoz faqat SHU kontekstda (TEST/real) qidiriladi va yaratiladi.
-- Avvalgi xatti-harakat (0002): telefon bo'yicha har qanday mijoz olinardi →
-- TEST lid real mijozga bog'lanib, keyingi buyurtma real bo'lib qolardi.
create or replace function win_lead(p_lead uuid)
returns uuid language plpgsql security invoker set search_path = public as $$
declare
  l    leads;
  cust uuid;
begin
  select * into l from leads where id = p_lead;  -- RLS: ko'rinmasa topilmaydi
  if not found then
    raise exception 'Lid topilmadi yoki ruxsat yo''q';
  end if;
  if l.phone is null then
    raise exception 'Mijoz yaratish uchun telefon raqami kerak';
  end if;

  cust := l.customer_id;
  if cust is null then
    select id into cust from customers
    where company_id = l.company_id
      and is_test = l.is_test
      and right(regexp_replace(phone, '\D', '', 'g'), 9)
        = right(regexp_replace(l.phone, '\D', '', 'g'), 9)
    limit 1;
  end if;
  if cust is null and exists (
    select 1 from customers c
    where c.company_id = l.company_id and c.merged_into is null and c.is_test <> l.is_test
      and right(regexp_replace(c.phone, '\D', '', 'g'), 9) = right(regexp_replace(l.phone, '\D', '', 'g'), 9)
  ) then
    -- Raqam boshqa kontekstdagi (TEST↔real) mijozniki: bog'lamaymiz va o'zgartirmaymiz
    raise exception '% lid boshqa kontekstdagi mijoz raqamiga ega — konvertatsiya bloklandi (real mijoz o''zgarmadi)',
      case when l.is_test then 'TEST' else 'Real' end;
  end if;
  if cust is null then
    insert into customers (company_id, full_name, phone, notes, is_test)
    values (l.company_id, l.full_name, l.phone, l.interest, l.is_test)
    returning id into cust;
  end if;

  update leads set stage = 'won', customer_id = cust where id = p_lead;
  return cust;
end $$;

-- ---------------------------------------------------------------------
-- 3. Yagona hisob: kassa va CRM davr ko'rsatkichlari (limitsiz, yarim ochiq oraliq)
--    security invoker: chaqiruvchining RLS ruxsatlari amal qiladi (ro'yxat bilan bir xil).
-- ---------------------------------------------------------------------
create or replace function _period_bounds(p_from date, p_to date, out t_from timestamptz, out t_to timestamptz)
language sql immutable set search_path = public as $$
  select (p_from::text || ' 00:00:00+05')::timestamptz, ((p_to + 1)::text || ' 00:00:00+05')::timestamptz
$$;
revoke execute on function _period_bounds(date, date) from public, anon;
grant execute on function _period_bounds(date, date) to authenticated, service_role;

create or replace function cash_totals(p_company uuid, p_from date, p_to date, p_test boolean default false)
returns jsonb language plpgsql stable security invoker set search_path = public as $$
declare b record; r jsonb;
begin
  if auth.uid() is not null and not has_perm(p_company, 'money.view') then
    raise exception 'Ruxsat yo''q';
  end if;
  if p_from is null or p_to is null or p_to < p_from then
    raise exception 'Sana oralig''i noto''g''ri';
  end if;
  b := _period_bounds(p_from, p_to);
  select jsonb_build_object(
    'from', p_from, 'to', p_to, 'is_test', p_test,
    'count', count(*),
    'received', coalesce(sum(amount) filter (where direction = 'in' and kind <> 'refund'), 0),
    'refunds',  coalesce(sum(amount) filter (where kind = 'refund'), 0),
    'out',      coalesce(sum(amount) filter (where direction = 'out' and kind <> 'refund'), 0),
    'net',      coalesce(sum(case when direction = 'out' or kind = 'refund' then -amount else amount end), 0),
    'by_method', coalesce((
      select jsonb_object_agg(method, jsonb_build_object('in', i, 'out', o)) from (
        select method::text,
               coalesce(sum(amount) filter (where direction = 'in' and kind <> 'refund'), 0) i,
               coalesce(sum(amount) filter (where direction = 'out' or kind = 'refund'), 0) o
        from payments
        where company_id = p_company and voided_at is null and is_test = p_test
          and paid_at >= b.t_from and paid_at < b.t_to
        group by method) m), '{}'::jsonb))
  into r
  from payments
  where company_id = p_company and voided_at is null and is_test = p_test
    and paid_at >= b.t_from and paid_at < b.t_to;
  return r;
end $$;

create or replace function crm_period_metrics(p_company uuid, p_from date, p_to date, p_test boolean default false)
returns jsonb language plpgsql stable security invoker set search_path = public as $$
declare b record;
begin
  if auth.uid() is not null and not has_perm(p_company, 'reports.view') then
    raise exception 'Ruxsat yo''q';
  end if;
  b := _period_bounds(p_from, p_to);
  return jsonb_build_object(
    'from', p_from, 'to', p_to, 'is_test', p_test,
    'leads', (select count(*) from leads where company_id = p_company and is_test = p_test and merged_into is null
                and created_at >= b.t_from and created_at < b.t_to),
    'won',   (select count(*) from leads where company_id = p_company and is_test = p_test and merged_into is null
                and stage in ('won', 'converted') and created_at >= b.t_from and created_at < b.t_to),
    'by_source', coalesce((
      select jsonb_agg(jsonb_build_object('source', source, 'leads', n, 'won', w) order by n desc) from (
        select source::text, count(*) n, count(*) filter (where stage in ('won', 'converted')) w
        from leads where company_id = p_company and is_test = p_test and merged_into is null
          and created_at >= b.t_from and created_at < b.t_to
        group by source) s), '[]'::jsonb),
    'orders', (select count(*) from orders where company_id = p_company and is_test = p_test
                 and status not in ('draft', 'cancelled') and created_at >= b.t_from and created_at < b.t_to),
    'orders_value', (select coalesce(sum(sale_total - discount), 0) from orders where company_id = p_company
                 and is_test = p_test and status not in ('draft', 'cancelled')
                 and created_at >= b.t_from and created_at < b.t_to),
    'cash', cash_totals(p_company, p_from, p_to, p_test)
  );
end $$;

revoke execute on function cash_totals(uuid, date, date, boolean) from public, anon;
revoke execute on function crm_period_metrics(uuid, date, date, boolean) from public, anon;
grant execute on function cash_totals(uuid, date, date, boolean) to authenticated, service_role;
grant execute on function crm_period_metrics(uuid, date, date, boolean) to authenticated, service_role;

-- ---------------------------------------------------------------------
-- 4. CRM oylik hisobot va dashboard — TEST to'lovlar/buyurtmalarsiz
--    (0021 dagi matn; faqat "and not is_test" qo'shilgan)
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
        from leads where company_id = p_company and stage = 'lost' and merged_into is null and not is_test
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
      from payments where company_id = p_company and voided_at is null and not is_test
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
        where o.company_id = p_company and r.started_at >= m_from and r.started_at < m_to and not o.is_test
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
      and voided_at is null and not is_test and paid_at >= m0;
  end if;

  with
  pay as (
    select date_trunc('month', paid_at at time zone tz) as m, paid_at,
           case when kind = 'refund' then -amount else amount end as amt
    from payments
    where company_id = p_company and direction = 'in' and voided_at is null and not is_test and paid_at >= y0 and money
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

-- ---------------------------------------------------------------------
-- 5. Moliya moduli (0023, faza-3) — mavjud bo'lsa TEST filtri bilan qayta yaratish.
--    0023 dagi matn; faqat "p.voided_at is null" → "... and not p.is_test".
-- ---------------------------------------------------------------------
create or replace function _fin_test_isolation_patch()
returns text language plpgsql set search_path = public as $patch$
begin
  if to_regclass('public.money_accounts') is null or to_regprocedure('public.cash_flow(uuid,date,date)') is null then
    return 'moliya moduli yo''q — o''tkazib yuborildi';
  end if;
  execute $fin$
create or replace function account_balances(p_company uuid, p_at date default null)
returns table (account_id uuid, name text, kind text, is_active boolean, opening bigint,
               inflow bigint, outflow bigint, transfers_net bigint, balance bigint)
language plpgsql stable security definer set search_path = public as $$
declare
  lim timestamptz := case when p_at is null then 'infinity'::timestamptz
                          else ((p_at + 1)::text || ' 00:00:00+05')::timestamptz end;
begin
  perform _fin_guard(p_company);
  return query
  select a.id, a.name, a.kind, a.is_active, a.opening_balance,
         coalesce(pm.inn, 0)::bigint, coalesce(pm.outt, 0)::bigint, coalesce(tr.net, 0)::bigint,
         (a.opening_balance + coalesce(pm.inn, 0) - coalesce(pm.outt, 0) + coalesce(tr.net, 0))::bigint
  from money_accounts a
  left join lateral (
    select sum(p.amount) filter (where _pay_signed(p.direction, p.kind, p.amount) > 0) inn,
           sum(p.amount) filter (where _pay_signed(p.direction, p.kind, p.amount) < 0) outt
    from payments p where p.account_id = a.id and p.voided_at is null and not p.is_test and p.paid_at < lim) pm on true
  left join lateral (
    select sum(case when t.to_account = a.id then t.amount else -t.amount end) net
    from account_transfers t
    where (t.to_account = a.id or t.from_account = a.id) and t.voided_at is null and t.transferred_at < lim) tr on true
  where a.company_id = p_company
  order by a.sort, a.created_at;
end $$;

create or replace function cash_flow(p_company uuid, p_from date, p_to date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  t_from timestamptz := (p_from::text || ' 00:00:00+05')::timestamptz;
  t_to   timestamptz := ((p_to + 1)::text || ' 00:00:00+05')::timestamptz;
  opening bigint;
  months  jsonb;
begin
  perform _fin_guard(p_company);
  if p_to < p_from then raise exception 'Sana oralig''i noto''g''ri'; end if;

  select coalesce(sum(b.balance), 0) into opening from account_balances(p_company, p_from - 1) b;

  select coalesce(jsonb_agg(x order by x.month), '[]') into months from (
    select to_char(date_trunc('month', p.paid_at at time zone 'Asia/Tashkent'), 'YYYY-MM') as month,
           coalesce(sum(p.amount) filter (where p.direction = 'in' and p.kind in ('advance', 'balance')), 0) as customers_in,
           coalesce(sum(p.amount) filter (where p.direction = 'in' and p.kind = 'other'), 0)                 as other_in,
           coalesce(sum(p.amount) filter (where p.kind = 'refund'), 0)                                       as refunds,
           coalesce(sum(p.amount) filter (where p.direction = 'out' and p.kind = 'factory'), 0)              as factory_out,
           coalesce(sum(p.amount) filter (where p.direction = 'out' and p.kind = 'delivery' and p.order_id is not null), 0) as delivery_out,
           coalesce(sum(p.amount) filter (where _is_opex(p.direction, p.kind, p.order_id)), 0)               as opex_out,
           coalesce(sum(_pay_signed(p.direction, p.kind, p.amount)), 0)                                     as net
    from payments p
    where p.company_id = p_company and p.voided_at is null and not p.is_test and p.paid_at >= t_from and p.paid_at < t_to
    group by 1) x;

  return jsonb_build_object(
    'from', p_from, 'to', p_to,
    'opening', opening,
    'months', months,
    'opex_by_category', coalesce((
      select jsonb_agg(y order by y.amount desc) from (
        select coalesce(c.name, 'Boshqa') as category, sum(p.amount) as amount
        from payments p left join expense_categories c on c.id = p.category_id
        where p.company_id = p_company and p.voided_at is null and not p.is_test and p.paid_at >= t_from and p.paid_at < t_to
          and _is_opex(p.direction, p.kind, p.order_id)
        group by 1) y), '[]'),
    'net', coalesce((select sum((m ->> 'net')::bigint) from jsonb_array_elements(months) m), 0),
    'closing', opening + coalesce((select sum((m ->> 'net')::bigint) from jsonb_array_elements(months) m), 0)
  );
end $$;

create or replace function profit_loss(p_company uuid, p_from date, p_to date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  t_from timestamptz := (p_from::text || ' 00:00:00+05')::timestamptz;
  t_to   timestamptz := ((p_to + 1)::text || ' 00:00:00+05')::timestamptz;
  r record;
  opex bigint;
  gross bigint;
begin
  perform _fin_guard(p_company);
  if p_to < p_from then raise exception 'Sana oralig''i noto''g''ri'; end if;

  select count(*) as orders,
         coalesce(sum(f.revenue), 0) as revenue,
         coalesce(sum(f.cost_total), 0) as cogs,
         coalesce(sum(f.delivery_cost), 0) as delivery,
         count(*) filter (where f.cost_total is null) as missing,
         coalesce(jsonb_agg(jsonb_build_object('order_id', f.order_id, 'number', f.number))
                    filter (where f.cost_total is null), '[]') as missing_orders
    into r
  from order_finance f
  where f.company_id = p_company and not f.is_test and f.recognized
    and f.delivered_at >= t_from and f.delivered_at < t_to;

  select coalesce(sum(p.amount), 0) into opex
  from payments p
  where p.company_id = p_company and p.voided_at is null and not p.is_test and p.paid_at >= t_from and p.paid_at < t_to
    and _is_opex(p.direction, p.kind, p.order_id);

  gross := case when r.missing = 0 then r.revenue - r.cogs - r.delivery end;

  return jsonb_build_object(
    'from', p_from, 'to', p_to,
    'orders', r.orders,
    'revenue', r.revenue,
    'cogs', case when r.missing = 0 then r.cogs end,
    'cogs_known', r.cogs,
    'delivery', r.delivery,
    'gross_profit', gross,
    'gross_margin', case when gross is not null and r.revenue > 0 then round(gross * 100.0 / r.revenue, 1) end,
    'opex', opex,
    'opex_by_category', coalesce((
      select jsonb_agg(y order by y.amount desc) from (
        select coalesce(c.name, 'Boshqa') as category, sum(p.amount) as amount
        from payments p left join expense_categories c on c.id = p.category_id
        where p.company_id = p_company and p.voided_at is null and not p.is_test and p.paid_at >= t_from and p.paid_at < t_to
          and _is_opex(p.direction, p.kind, p.order_id)
        group by 1) y), '[]'),
    'net_profit', case when gross is not null then gross - opex end,
    'missing_cost', r.missing,
    'missing_orders', r.missing_orders
  );
end $$;

create or replace function budget_vs_actual(p_company uuid, p_month date)
returns table (category_id uuid, category text, budget bigint, actual bigint, remaining bigint)
language plpgsql stable security definer set search_path = public as $$
declare
  m      date := date_trunc('month', p_month)::date;
  t_from timestamptz := (m::text || ' 00:00:00+05')::timestamptz;
  t_to   timestamptz := ((m + interval '1 month')::date::text || ' 00:00:00+05')::timestamptz;
begin
  perform _fin_guard(p_company);
  return query
  select c.id, c.name, b.amount,
         coalesce(a.total, 0)::bigint,
         (b.amount - coalesce(a.total, 0))::bigint
  from expense_categories c
  left join budgets b on b.category_id = c.id and b.month = m
  left join lateral (
    select sum(p.amount) total from payments p
    where p.category_id = c.id and p.voided_at is null and not p.is_test and p.paid_at >= t_from and p.paid_at < t_to) a on true
  where c.company_id = p_company and (c.is_active or b.amount is not null or a.total is not null)
  order by c.sort, c.name;
end $$;
  $fin$;
  return 'moliya funksiyalari TEST filtri bilan yangilandi';
end $patch$;
revoke execute on function _fin_test_isolation_patch() from public, anon, authenticated;

select _fin_test_isolation_patch();
