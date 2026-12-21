-- =====================================================================
-- 0024: IBRAT BUSINESS OS — 3b: zavodlar reytingi va portal xavfsizligi
--   * factory_scorecard: muddatida bajarish %, o'rtacha tayyorlash kuni, o'rtacha kechikish,
--     qayta ishlash (sifat nazoratidan qaytgan), ishdagi buyurtmalar, obyektiv ball (0–100)
--   * Portal havolasi muddatli: 90 kun; yangilanganda muddat qaytadan boshlanadi;
--     "bekor qilish" — darhol yopiladi. Muddati o'tgan havola ishlamaydi.
--   * production_board: kunlar Toshkent sanasi bo'yicha (UTC current_date emas)
-- =====================================================================

alter table factories
  add column if not exists portal_expires_at timestamptz not null default (now() + interval '90 days');

-- Token o'zgarsa — muddat yangidan (agar so'rovda muddat alohida berilmagan bo'lsa)
create or replace function factories_portal_rotate()
returns trigger language plpgsql as $$
begin
  if new.portal_token is distinct from old.portal_token
     and new.portal_expires_at is not distinct from old.portal_expires_at then
    new.portal_expires_at := now() + interval '90 days';
  end if;
  return new;
end $$;
drop trigger if exists factories_portal_rotate on factories;
create trigger factories_portal_rotate before update of portal_token on factories
  for each row execute function factories_portal_rotate();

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
  if f.portal_expires_at <= now() then
    raise exception 'Havola muddati tugagan. Kompaniyadan yangi havola so''rang';
  end if;
  return f;
end $$;

-- ---------------------------------------------------------------------
-- Zavod ko'rsatkichlari (faqat test bo'lmagan, bekor qilinmagan buyurtmalar)
-- ---------------------------------------------------------------------
create or replace view factory_scorecard with (security_invoker = true) as
with done as (
  select o.id, o.factory_id, o.factory_due,
         s.first_at,
         r.first_ready,
         r.readies,
         (r.first_ready at time zone 'Asia/Tashkent')::date as ready_day
  from orders o
  join lateral (select min(started_at) first_at from order_stages where order_id = o.id) s on true
  join lateral (
    select min(started_at) first_ready, count(*) readies
    from order_stages where order_id = o.id and stage = 'ready') r on r.first_ready is not null
  where o.factory_id is not null and not o.is_test and o.status <> 'cancelled'
),
agg as (
  select f.id as factory_id, f.company_id, f.name, f.rating,
         (select count(*) from orders o where o.factory_id = f.id and not o.is_test
            and o.status in ('sent_to_factory', 'in_production', 'quality_check')) as active,
         (select count(*) from orders o where o.factory_id = f.id and not o.is_test
            and o.status in ('sent_to_factory', 'in_production')
            and o.factory_due < (now() at time zone 'Asia/Tashkent')::date) as overdue_now,
         count(d.id) as done,
         count(d.id) filter (where d.factory_due is not null and d.ready_day <= d.factory_due) as on_time,
         count(d.id) filter (where d.factory_due is not null) as with_due,
         round(avg(extract(epoch from d.first_ready - d.first_at) / 86400)::numeric, 1) as avg_days,
         round(avg(d.ready_day - d.factory_due) filter (where d.ready_day > d.factory_due)::numeric, 1) as avg_delay_days,
         count(d.id) filter (where d.readies > 1) as reworked
  from factories f
  left join done d on d.factory_id = f.id
  group by f.id, f.company_id, f.name, f.rating
)
select a.*,
       case when a.with_due > 0 then round(a.on_time * 100.0 / a.with_due) end as on_time_pct,
       case when a.done > 0 then round(a.reworked * 100.0 / a.done) end as rework_pct,
       -- Ball: muddat 50%, sifat (qayta ishlashsiz) 30%, egasining bahosi 20%. Kamida 3 ta bajarilgan buyurtma kerak.
       case when a.done >= 3 then round(
              coalesce(a.on_time * 1.0 / nullif(a.with_due, 0), 0.5) * 50
            + (1 - a.reworked * 1.0 / a.done) * 30
            + coalesce(a.rating, 3) / 5.0 * 20) end as score
from agg a;
grant select on factory_scorecard to authenticated;

-- ---------------------------------------------------------------------
-- production_board: Toshkent sanasi
-- ---------------------------------------------------------------------
create or replace view production_board with (security_invoker = true) as
select o.id, o.company_id, o.number, o.status, o.deadline, o.factory_due, o.factory_id, o.manager_id,
       f.name as factory_name,
       s.stage as current_stage,
       s.started_at as stage_started_at,
       (t.today - (s.started_at at time zone 'Asia/Tashkent')::date) as days_in_stage,
       (o.factory_due - t.today) as factory_days_left,
       (o.deadline - t.today) as deadline_days_left,
       (select string_agg(i.title || case when i.qty > 1 then ' ×' || i.qty else '' end, ', ' order by i.title)
          from order_items i where i.order_id = o.id) as items_summary
from orders o
cross join lateral (select (now() at time zone 'Asia/Tashkent')::date as today) t
left join factories f on f.id = o.factory_id
left join lateral (
  select order_stages.stage, order_stages.started_at from order_stages
  where order_stages.order_id = o.id and order_stages.finished_at is null
  order by order_stages.started_at desc limit 1) s on true
where o.status in ('sent_to_factory', 'in_production', 'quality_check', 'ready');
