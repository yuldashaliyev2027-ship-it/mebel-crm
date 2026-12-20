-- 0024 orqaga qaytarish
drop view if exists factory_scorecard;
drop trigger if exists factories_portal_rotate on factories;
drop function if exists factories_portal_rotate();
create or replace function _portal_factory(p_token text)
returns factories language plpgsql stable security definer set search_path = public as $$
declare f factories;
begin
  if p_token is null or length(p_token) < 24 then
    raise exception 'Havola noto''g''ri';
  end if;
  select * into f from factories where portal_token = p_token;
  if not found then
    raise exception 'Havola noto''g''ri yoki eskirgan';
  end if;
  return f;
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
alter table factories drop column if exists portal_expires_at;
