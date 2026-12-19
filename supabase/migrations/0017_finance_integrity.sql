-- =====================================================================
-- 0017: IBRAT BUSINESS OS — 1-bosqich: moliya va muddatlar yaxlitligi
--   * Tannarx 1 000 so'mdan kam bo'lsa — "kiritilmagan" deb hisoblanadi,
--     yangi yozuvda rad etiladi (1 so'm kabi "to'ldirgich" qiymatlar)
--   * order_finance: tannarx to'liq bo'lmasa foyda NULL (ishonchsiz raqam yo'q);
--     yangi ustunlar: cost_missing, advance_unconfirmed, recognized, delivered_at, is_test
--   * orders.expected_advance — tashqi manba (Mebel Market) aytgan, lekin kassada
--     TASDIQLANMAGAN avans. Kirim faqat vakolatli xodim to'lov kiritganda yoziladi.
--   * orders.delivered_at — daromad tan olingan sana (topshirilganda)
--   * is_test — test lid/mijoz/buyurtma hisobotlarga kirmaydi
--   * late_orders: Toshkent sanasi + zavod muddati mijoz muddatidan kech bo'lsa xavf
--   * dashboard_data: yalpi foyda faqat topshirilgan buyurtmalardan, sof foyda =
--     yalpi foyda − operatsion xarajatlar (tannarx to'liq bo'lsagina)
-- Barcha o'zgarishlar qo'shimcha (eski kod ishlashda davom etadi).
-- =====================================================================

alter table orders
  add column if not exists expected_advance bigint check (expected_advance >= 0),
  add column if not exists delivered_at     timestamptz,
  add column if not exists is_test          boolean not null default false;
alter table leads     add column if not exists is_test boolean not null default false;
alter table customers add column if not exists is_test boolean not null default false;

comment on column orders.expected_advance is
  'Tashqi manba aytgan avans (tasdiqlanmagan). Kassaga faqat payments orqali tushadi.';

-- ---------------------------------------------------------------------
-- Tannarx himoyasi: 0 < narx < 1000 so'm — xato kiritish
-- ---------------------------------------------------------------------
create or replace function _cost_guard()
returns trigger language plpgsql as $$
begin
  if new.cost_price is not null and new.cost_price < 1000 then
    raise exception 'Tannarx juda kichik (% so''m). Zavodning haqiqiy narxini kiriting yoki maydonni bo''sh qoldiring', new.cost_price
      using errcode = 'check_violation';
  end if;
  return new;
end $$;

drop trigger if exists order_item_costs_guard on order_item_costs;
create trigger order_item_costs_guard before insert or update of cost_price on order_item_costs
  for each row execute function _cost_guard();
drop trigger if exists product_costs_guard on product_costs;
create trigger product_costs_guard before insert or update of cost_price on product_costs
  for each row execute function _cost_guard();

-- ---------------------------------------------------------------------
-- Moliya ko'rinishi (eski ustunlar o'z joyida, yangilari oxirida)
-- ---------------------------------------------------------------------
create or replace view order_finance with (security_invoker = true) as
select
  o.id as order_id,
  o.company_id,
  o.number,
  o.status,
  o.sale_total - o.discount as revenue,
  coalesce(pin.total, 0)  as paid_by_customer,
  (o.sale_total - o.discount) - coalesce(pin.total, 0) as customer_debt,
  case when cst.missing = 0 then cst.total end as cost_total,
  pout.total              as paid_to_factory,
  case when cst.missing = 0 then cst.total - coalesce(pout.total, 0) end as factory_debt,
  coalesce(dl.total, 0)   as delivery_cost,
  case when cst.missing = 0 then (o.sale_total - o.discount) - cst.total - coalesce(dl.total, 0) end as profit,
  -- yangi
  cst.items               as items_count,
  cst.missing             as cost_missing,
  cst.suspicious          as cost_suspicious,
  o.expected_advance,
  greatest(coalesce(o.expected_advance, 0) - coalesce(adv.total, 0), 0) as advance_unconfirmed,
  o.status in ('delivered', 'closed') as recognized,
  o.delivered_at,
  o.is_test
from orders o
left join lateral (
  select sum(case when kind = 'refund' then -amount else amount end) total
  from payments where order_id = o.id and direction = 'in' and voided_at is null) pin on true
left join lateral (
  select sum(amount) total from payments
  where order_id = o.id and direction = 'out' and kind = 'factory' and voided_at is null) pout on true
left join lateral (
  select count(*)                                                                       as items,
         count(*) filter (where c.cost_price is null or c.cost_price < 1000)            as missing,
         count(*) filter (where c.cost_price is not null and c.cost_price < 1000)       as suspicious,
         sum(oi.qty * c.cost_price) filter (where c.cost_price >= 1000)                 as total
  from order_items oi left join order_item_costs c on c.order_item_id = oi.id
  where oi.order_id = o.id) cst on true
left join lateral (
  select sum(amount) total from payments
  where order_id = o.id and direction = 'in' and kind = 'advance' and voided_at is null) adv on true
left join lateral (
  select sum(cost) total from deliveries where order_id = o.id) dl on true;

grant select on order_finance to authenticated;

-- ---------------------------------------------------------------------
-- Daromad tan olinadigan sana
-- ---------------------------------------------------------------------
create or replace function orders_set_delivered_at()
returns trigger language plpgsql as $$
begin
  if new.status = 'delivered' and old.status is distinct from 'delivered' then
    new.delivered_at := coalesce(new.delivered_at, now());
  elsif new.status not in ('delivered', 'closed') then
    new.delivered_at := null;
  end if;
  return new;
end $$;
drop trigger if exists orders_set_delivered_at on orders;
create trigger orders_set_delivered_at before update of status on orders
  for each row execute function orders_set_delivered_at();

update orders o set delivered_at = coalesce(
  (select max(d.delivered_at) from deliveries d where d.order_id = o.id and d.status = 'delivered'), o.updated_at)
where o.status in ('delivered', 'closed') and o.delivered_at is null;

-- Zavod muddati: Toshkent sanasi bo'yicha (UTC 00:00–05:00 oralig'ida xato bo'lmasin)
create or replace function orders_set_factory_due()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'sent_to_factory' and old.status is distinct from 'sent_to_factory'
     and new.factory_due is null then
    new.factory_due := (now() at time zone 'Asia/Tashkent')::date
      + coalesce((select avg_days from factories where id = new.factory_id), 14);
  end if;
  return new;
end $$;

-- ---------------------------------------------------------------------
-- Kechikish xavfi: mijoz muddati yaqin/o'tgan YOKI zavod muddati mijoznikidan kech
-- ---------------------------------------------------------------------
create or replace view late_orders with (security_invoker = true) as
select o.id, o.company_id, o.number, o.status, o.deadline, o.factory_id, o.manager_id,
       (o.deadline - t.today) as days_left,
       o.factory_due,
       (o.factory_due is not null and o.factory_due > o.deadline) as factory_after_deadline
from orders o
cross join lateral (select (now() at time zone 'Asia/Tashkent')::date as today) t
where o.deadline is not null
  and not o.is_test
  and o.status not in ('delivered', 'closed', 'cancelled')
  and (o.deadline - t.today <= 3
       or (o.factory_due > o.deadline and o.status in ('sent_to_factory', 'in_production')));

grant select on late_orders to authenticated;

-- ---------------------------------------------------------------------
-- Test yozuvlar: "TEST ..." nomli lidlar avtomatik belgilanadi
-- ---------------------------------------------------------------------
create or replace function leads_flag_test()
returns trigger language plpgsql as $$
begin
  if new.full_name ~* '^\s*test\M' then new.is_test := true; end if;
  return new;
end $$;
drop trigger if exists leads_flag_test on leads;
create trigger leads_flag_test before insert on leads
  for each row execute function leads_flag_test();

-- ---------------------------------------------------------------------
-- Ma'lumotlarni tuzatish (o'chirmasdan)
-- ---------------------------------------------------------------------
-- 1) Izohda yozilgan avans → expected_advance (kassaga YOZILMAYDI)
update orders
set expected_advance = nullif(regexp_replace(
      substring(notes from 'avans ([0-9 ' || chr(160) || chr(8239) || ']+) so'), '\D', '', 'g'), '')::bigint
where expected_advance is null and notes ~ 'avans [0-9]';

-- 2) Nomi "TEST" bilan boshlanadigan lidlar
update leads set is_test = true where full_name ~* '^\s*test\M' and not is_test;

-- ---------------------------------------------------------------------
-- Dashboard: test yozuvlarsiz, tan olingan foyda, tasdiqlanmagan avanslar
-- ---------------------------------------------------------------------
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
    from leads l where l.company_id = p_company and l.created_at >= y0 and not l.is_test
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
      'won',          (select count(*) from lds where created_at >= m0 and stage = 'won'),
      'won_prev',     (select count(*) from lds where created_at >= m1 and created_at < same_day and stage = 'won'),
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
        'won',     (select count(*) from lds where lds.m = mm.m and stage = 'won')
      ) order by mm.m), '[]')
      from months mm
    ),

    'sources', (
      select coalesce(jsonb_agg(x order by (x->>'total')::int desc), '[]') from (
        select jsonb_build_object('source', source, 'total', count(*),
                                  'won', count(*) filter (where stage = 'won')) x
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
      'calls_today',   (select count(*) from leads where company_id = p_company and not is_test and stage in ('new', 'contacted', 'offer')
                                                       and next_contact_at < (today + 1)::timestamp at time zone tz),
      'unassigned',    (select count(*) from leads where company_id = p_company and not is_test and stage = 'new' and assigned_to is null),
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
