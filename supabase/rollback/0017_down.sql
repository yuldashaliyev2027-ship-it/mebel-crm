-- 0017 ni bekor qilish (rollback). Qo'shilgan ustunlar saqlanadi (ma'lumot yo'qolmasin).
-- Ko'rinishlar va funksiyalar 0001/0004/0005/0011 dagi holatiga qaytadi.
begin;
drop trigger if exists order_item_costs_guard on order_item_costs;
drop trigger if exists product_costs_guard on product_costs;
drop trigger if exists orders_set_delivered_at on orders;
drop trigger if exists leads_flag_test on leads;
drop function if exists _cost_guard(); drop function if exists orders_set_delivered_at(); drop function if exists leads_flag_test();
-- order_finance: yangi ustunlar olib tashlanishi uchun qayta yaratiladi (debtors bilan birga)
drop view if exists debtors; drop view if exists order_finance;
create view order_finance with (security_invoker = true) as
select
  o.id as order_id,
  o.company_id,
  o.number,
  o.status,
  o.sale_total - o.discount as revenue,
  coalesce(pin.total, 0)  as paid_by_customer,
  (o.sale_total - o.discount) - coalesce(pin.total, 0) as customer_debt,
  cst.total               as cost_total,
  pout.total              as paid_to_factory,
  cst.total - coalesce(pout.total, 0) as factory_debt,
  coalesce(dl.total, 0)   as delivery_cost,
  (o.sale_total - o.discount) - cst.total - coalesce(dl.total, 0) as profit
from orders o
left join lateral (
  select sum(case when kind = 'refund' then -amount else amount end) total
  from payments where order_id = o.id and direction = 'in' and voided_at is null) pin on true
left join lateral (
  select sum(amount) total from payments
  where order_id = o.id and direction = 'out' and kind = 'factory' and voided_at is null) pout on true
left join lateral (
  select sum(oi.qty * c.cost_price) total
  from order_items oi join order_item_costs c on c.order_item_id = oi.id
  where oi.order_id = o.id) cst on true
left join lateral (
  select sum(cost) total from deliveries where order_id = o.id) dl on true;
create view debtors with (security_invoker = true) as
select f.order_id, f.company_id, f.number, f.status, f.revenue, f.paid_by_customer, f.customer_debt,
       o.deadline, o.manager_id, c.id as customer_id, c.full_name as customer_name, c.phone as customer_phone,
       (select max(paid_at) from payments p
         where p.order_id = f.order_id and p.direction = 'in' and p.voided_at is null) as last_paid_at
from order_finance f
join orders o on o.id = f.order_id
join customers c on c.id = o.customer_id
where f.customer_debt > 0 and f.status not in ('draft', 'cancelled');
grant select on order_finance, debtors to authenticated;
drop view if exists late_orders;
create view late_orders with (security_invoker = true) as
select o.id, o.company_id, o.number, o.status, o.deadline, o.factory_id, o.manager_id,
       (o.deadline - current_date) as days_left
from orders o
where o.deadline is not null
  and o.status not in ('delivered', 'closed', 'cancelled')
  and o.deadline - current_date <= 3;
grant select on late_orders to authenticated;
create or replace function orders_set_factory_due()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'sent_to_factory' and old.status is distinct from 'sent_to_factory'
     and new.factory_due is null then
    new.factory_due := current_date
      + coalesce((select avg_days from factories where id = new.factory_id), 14);
  end if;
  return new;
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
begin
  if not has_perm(p_company, 'reports.view') then
    raise exception 'Ruxsat yo''q';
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
    where o.company_id = p_company and o.status not in ('draft', 'cancelled')
  ),
  lds as (
    select l.*, date_trunc('month', l.created_at at time zone tz) as m
    from leads l where l.company_id = p_company and l.created_at >= y0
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
                                            where company_id = p_company and status not in ('draft', 'cancelled')) end,
      'profit',       case when costs then (select coalesce(sum(f.profit), 0) from order_finance f
                                            join orders o on o.id = f.order_id
                                            where f.company_id = p_company and f.status not in ('draft', 'cancelled')
                                              and o.created_at >= m0) end,
      'profit_prev',  case when costs then (select coalesce(sum(f.profit), 0) from order_finance f
                                            join orders o on o.id = f.order_id
                                            where f.company_id = p_company and f.status not in ('draft', 'cancelled')
                                              and o.created_at >= m1 and o.created_at < same_day) end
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
      'calls_today',   (select count(*) from leads where company_id = p_company and stage in ('new', 'contacted', 'offer')
                                                       and next_contact_at < (today + 1)::timestamp at time zone tz),
      'unassigned',    (select count(*) from leads where company_id = p_company and stage = 'new' and assigned_to is null),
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
commit;
