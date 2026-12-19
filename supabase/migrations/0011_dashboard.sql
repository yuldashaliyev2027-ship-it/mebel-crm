-- =====================================================================
-- 0011: Dashboard — bitta so'rovda barcha ko'rsatkichlar
--   * companies.monthly_target — oylik tushum rejasi
--   * dashboard_data(company) — invoker: RLS o'zi cheklaydi;
--     foyda faqat costs.view, pul faqat money.view bo'lsa qaytadi
-- =====================================================================

alter table companies add column if not exists monthly_target bigint check (monthly_target >= 0);

create or replace function set_monthly_target(p_company uuid, p_target bigint)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_owner(p_company) then raise exception 'Faqat egasi'; end if;
  update companies set monthly_target = nullif(p_target, 0) where id = p_company;
end $$;
revoke execute on function set_monthly_target(uuid, bigint) from public, anon;
grant execute on function set_monthly_target(uuid, bigint) to authenticated;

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
