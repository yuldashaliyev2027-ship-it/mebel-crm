-- =====================================================================
-- Mebel CRM — 0004: ishlab chiqarish trekeri va zavod portali
--   * orders.factory_due: zavod va'da qilgan tayyor bo'lish sanasi
--     (zavodga yuborilganda zavodning o'rtacha muddatidan avtomatik)
--   * set_production_stage: bosqichni o'zgartirish (xodim uchun)
--     — buyurtma holati avtomatik: zavodga yuborildi → ishlab chiqarishda → tayyor
--   * production_board: doska uchun ko'rinish
--   * portal_orders / portal_set_stage: zavod portali (login yo'q, maxfiy havola).
--     Faqat server (service role) chaqiradi. Narx va mijoz ma'lumoti chiqmaydi.
-- =====================================================================

alter table orders add column factory_due date;
alter table order_stages add column photos text[] not null default '{}';

-- Tayyor buyurtmani qayta ishlashga qaytarish mumkin bo'lsin (nuqson topilsa)
create or replace function orders_status_guard()
returns trigger language plpgsql as $$
declare
  allowed order_status[];
begin
  if new.status = old.status then return new; end if;

  allowed := case old.status
    when 'draft'           then array['confirmed', 'cancelled']
    when 'confirmed'       then array['draft', 'sent_to_factory', 'cancelled']
    when 'sent_to_factory' then array['confirmed', 'in_production', 'cancelled']
    when 'in_production'   then array['ready', 'cancelled']
    when 'ready'           then array['in_production', 'delivering', 'delivered']
    when 'delivering'      then array['ready', 'delivered']
    when 'delivered'       then array['closed']
    when 'closed'          then array[]::text[]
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

-- Zavodga yuborilganda zavod muddatini avtomatik qo'yish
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

create trigger orders_set_factory_due
  before update of status on orders
  for each row execute function orders_set_factory_due();

-- ---------------------------------------------------------------------
-- Bosqichni qo'llash (ichki). To'g'ridan-to'g'ri chaqirib bo'lmaydi.
-- Bir xil bosqich qayta yuborilsa — yangi qator emas, izoh va rasm qo'shiladi.
-- ---------------------------------------------------------------------
create or replace function _apply_stage(
  p_order uuid, p_stage production_stage, p_note text, p_photo text,
  p_member uuid, p_by_factory boolean
) returns void language plpgsql security definer set search_path = public as $$
declare
  o    orders;
  cur  order_stages;
begin
  select * into o from orders where id = p_order for update;
  if not found then raise exception 'Buyurtma topilmadi'; end if;
  if o.status not in ('sent_to_factory', 'in_production', 'ready') then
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

  -- Buyurtma holatini bosqichga moslash
  if p_stage = 'ready' then
    if o.status = 'sent_to_factory' then
      update orders set status = 'in_production' where id = p_order;
    end if;
    if o.status <> 'ready' then
      update orders set status = 'ready' where id = p_order;
    end if;
  elsif o.status in ('sent_to_factory', 'ready') then
    update orders set status = 'in_production' where id = p_order;
  end if;
end $$;
revoke execute on function _apply_stage(uuid, production_stage, text, text, uuid, boolean)
  from public, anon, authenticated;

-- Xodim uchun
create or replace function set_production_stage(
  p_order uuid, p_stage production_stage, p_note text default null, p_photo text default null
) returns void language plpgsql security definer set search_path = public as $$
declare cid uuid;
begin
  select company_id into cid from orders where id = p_order;
  if cid is null or not has_perm(cid, 'production.edit') then
    raise exception 'Ishlab chiqarish bosqichini o''zgartirishga ruxsat yo''q';
  end if;
  perform _apply_stage(p_order, p_stage, p_note, p_photo, current_member_id(cid), false);
end $$;

-- ---------------------------------------------------------------------
-- Doska
-- ---------------------------------------------------------------------
create view production_board with (security_invoker = true) as
select
  o.id, o.company_id, o.number, o.status, o.deadline, o.factory_due, o.factory_id, o.manager_id,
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
  select stage, started_at from order_stages
  where order_id = o.id and finished_at is null
  order by started_at desc limit 1
) s on true
where o.status in ('sent_to_factory', 'in_production', 'ready');

grant select on production_board to authenticated;

-- ---------------------------------------------------------------------
-- Zavod portali. Kirish: factories.portal_token (maxfiy havola).
-- ---------------------------------------------------------------------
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

-- Zavodga ko'rinadigan buyurtmalar: narx, mijoz ismi/telefoni YO'Q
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
      where o.factory_id = f.id and o.status in ('sent_to_factory', 'in_production', 'ready')
    ), '[]'::jsonb)
  );
end $$;

create or replace function portal_set_stage(
  p_token text, p_order uuid, p_stage production_stage, p_note text default null, p_photo text default null
) returns uuid language plpgsql security definer set search_path = public as $$
declare f factories;
begin
  f := _portal_factory(p_token);
  if not exists (select 1 from orders where id = p_order and factory_id = f.id) then
    raise exception 'Bu buyurtma sizning zavodingizga tegishli emas';
  end if;
  perform _apply_stage(p_order, p_stage, p_note, p_photo, null, true);
  return f.company_id;   -- server rasm yo'lini tekshirish uchun
end $$;

-- Portal funksiyalari faqat serverdan (service role) chaqiriladi
revoke execute on function _portal_factory(text) from public, anon, authenticated;
revoke execute on function portal_orders(text) from public, anon, authenticated;
revoke execute on function portal_set_stage(text, uuid, production_stage, text, text) from public, anon, authenticated;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function portal_orders(text) to service_role;
    grant execute on function portal_set_stage(text, uuid, production_stage, text, text) to service_role;
    grant execute on function _portal_factory(text) to service_role;
  end if;
end $$;
