-- =====================================================================
-- 0026: IBRAT BUSINESS OS — 3c: logistika va lavozimlar
--   * Yangi ruxsat stock.edit (omborchi): ombor harakati zavod/katalogni tahrirlamasdan
--   * Transport vositalari; yetkazishga mashina, o'rnatuvchi (brigada boshlig'i) va "o'rnatish kerak" belgisi
--   * logistics_report: haydovchi/mashina bo'yicha yetkazishlar, muvaffaqiyat, xarajat, vaqtida yetkazish
--   * Yangi lavozimlar (direktor, marketing, omborchi) faqat taklif qilinadigan ruxsatlar to'plami —
--     haqiqiy vakolat har doim ruxsatlar ro'yxatidan (RBAC) tekshiriladi
-- =====================================================================

insert into permissions (key, label, grp) values
  ('stock.edit', 'Omborda kirim, chiqim, rezerv va inventarizatsiya', 'Zavodlar')
on conflict (key) do nothing;

-- Ombor harakati: katalog tahrirlovchisi YOKI omborchi
create or replace function stock_move(
  p_product uuid, p_warehouse uuid, p_kind stock_move_kind, p_qty integer,
  p_note text default null, p_order uuid default null, p_unit_cost bigint default null
) returns uuid language plpgsql security definer set search_path = public as $$
declare
  p    products;
  w    warehouses;
  lvl  record;
  q    int := p_qty;
  v_id uuid;
begin
  select * into p from products where id = p_product;
  select * into w from warehouses where id = p_warehouse;
  if p.id is null or w.id is null or p.company_id <> w.company_id then
    raise exception 'Mahsulot yoki ombor topilmadi';
  end if;
  if not (has_perm(p.company_id, 'factories.edit') or has_perm(p.company_id, 'stock.edit')) then
    raise exception 'Ombor harakatiga ruxsat yo''q' using errcode = 'insufficient_privilege';
  end if;
  if p_kind in ('transfer_out', 'transfer_in') then
    raise exception 'Ko''chirish uchun stock_transfer() ishlating';
  end if;
  if p_kind = 'adjust' then
    if p_qty is null or p_qty < 0 then raise exception 'Sanalgan son 0 yoki undan katta bo''lsin'; end if;
  elsif p_qty is null or p_qty <= 0 then
    raise exception 'Soni 1 dan kam bo''lmasin';
  end if;

  -- shu ombordagi qoldiq (qulf bilan — parallel chiqimlar manfiyga tushirmasin)
  perform 1 from warehouses where id = p_warehouse for update;
  select coalesce(sum(case when kind in ('in', 'transfer_in') then qty
                           when kind in ('out', 'transfer_out') then -qty
                           when kind = 'adjust' then qty else 0 end), 0) as on_hand,
         coalesce(sum(case when kind = 'reserve' then qty when kind = 'unreserve' then -qty else 0 end), 0) as reserved
    into lvl
  from stock_movements where product_id = p_product and warehouse_id = p_warehouse;

  if p_kind = 'out' and q > lvl.on_hand then
    raise exception 'Omborda yetarli emas: % dona bor', lvl.on_hand;
  end if;
  if p_kind = 'reserve' and q > lvl.on_hand - lvl.reserved then
    raise exception 'Rezerv uchun yetarli emas: % dona bo''sh', lvl.on_hand - lvl.reserved;
  end if;
  if p_kind = 'unreserve' and q > lvl.reserved then
    raise exception 'Rezervda faqat % dona bor', lvl.reserved;
  end if;
  if p_kind = 'adjust' then
    q := p_qty - lvl.on_hand;
    if q = 0 then return null; end if;   -- farq yo'q
  end if;

  insert into stock_movements (company_id, product_id, warehouse_id, kind, qty, unit_cost, order_id, note, created_by)
  values (p.company_id, p_product, p_warehouse, p_kind, q,
          case when p_kind = 'in' then p_unit_cost end, p_order,
          coalesce(nullif(trim(p_note), ''), case when p_kind = 'adjust' then 'Inventarizatsiya' end),
          current_member_id(p.company_id))
  returning id into v_id;
  return v_id;
end $$;

create or replace function stock_transfer(p_product uuid, p_from uuid, p_to uuid, p_qty integer, p_note text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  p    products;
  a    warehouses;
  b    warehouses;
  have int;
  t    uuid := gen_random_uuid();
  me   uuid;
begin
  select * into p from products where id = p_product;
  select * into a from warehouses where id = p_from for update;
  select * into b from warehouses where id = p_to;
  if p.id is null or a.id is null or b.id is null or a.company_id <> p.company_id or b.company_id <> p.company_id then
    raise exception 'Mahsulot yoki ombor topilmadi';
  end if;
  if not (has_perm(p.company_id, 'factories.edit') or has_perm(p.company_id, 'stock.edit')) then
    raise exception 'Ombor harakatiga ruxsat yo''q' using errcode = 'insufficient_privilege';
  end if;
  if a.id = b.id then raise exception 'Boshqa omborni tanlang'; end if;
  if p_qty is null or p_qty <= 0 then raise exception 'Soni 1 dan kam bo''lmasin'; end if;

  select coalesce(sum(case when kind in ('in', 'transfer_in') then qty
                           when kind in ('out', 'transfer_out') then -qty
                           when kind = 'adjust' then qty
                           when kind = 'reserve' then -qty when kind = 'unreserve' then qty else 0 end), 0)
    into have
  from stock_movements where product_id = p_product and warehouse_id = p_from;
  if p_qty > have then raise exception 'Ko''chirish uchun yetarli emas: % dona bo''sh', have; end if;

  me := current_member_id(p.company_id);
  insert into stock_movements (company_id, product_id, warehouse_id, kind, qty, transfer_id, note, created_by) values
    (p.company_id, p_product, a.id, 'transfer_out', p_qty, t, nullif(trim(p_note), ''), me),
    (p.company_id, p_product, b.id, 'transfer_in',  p_qty, t, nullif(trim(p_note), ''), me);
  return t;
end $$;

-- ---------------------------------------------------------------------
-- Transport
-- ---------------------------------------------------------------------
create table if not exists vehicles (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null references companies(id) on delete cascade,
  name        text not null check (length(trim(name)) >= 2),
  plate       text,
  capacity    text,
  is_own      boolean not null default true,   -- o'zimizniki yoki yollanadigan (taksi/yuk tashuvchi)
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  unique (company_id, name)
);
alter table vehicles enable row level security;
create policy "transport: ko'rish" on vehicles for select to authenticated using (is_member(company_id));
create policy "transport: yozish" on vehicles for all to authenticated
  using (has_perm(company_id, 'deliveries.edit')) with check (has_perm(company_id, 'deliveries.edit'));
drop trigger if exists vehicles_log on vehicles;
create trigger vehicles_log after insert or update or delete on vehicles
  for each row execute function log_activity();

alter table deliveries
  add column if not exists vehicle_id       uuid references vehicles(id) on delete set null,
  add column if not exists installer_id     uuid references members(id) on delete set null,
  add column if not exists install_required boolean not null default false;

create or replace function deliveries_check_refs()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.vehicle_id is not null
     and not exists (select 1 from vehicles where id = new.vehicle_id and company_id = new.company_id) then
    raise exception 'Transport topilmadi';
  end if;
  if new.installer_id is not null
     and not exists (select 1 from members where id = new.installer_id and company_id = new.company_id) then
    raise exception 'O''rnatuvchi topilmadi';
  end if;
  return new;
end $$;
drop trigger if exists deliveries_check_refs on deliveries;
create trigger deliveries_check_refs before insert or update of vehicle_id, installer_id on deliveries
  for each row execute function deliveries_check_refs();

-- ---------------------------------------------------------------------
-- Logistika hisoboti (deliveries.view_all)
-- Vaqtida: rejalashtirilgan kun ichida topshirilgan (Toshkent sanasi)
-- ---------------------------------------------------------------------
create or replace function logistics_report(p_company uuid, p_from date, p_to date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  t_from timestamptz := (p_from::text || ' 00:00:00+05')::timestamptz;
  t_to   timestamptz := ((p_to + 1)::text || ' 00:00:00+05')::timestamptz;
begin
  if not has_perm(p_company, 'deliveries.view_all') then
    raise exception 'Logistika hisobotiga ruxsat yo''q' using errcode = 'insufficient_privilege';
  end if;
  return jsonb_build_object(
    'totals', (
      select jsonb_build_object(
        'planned', count(*),
        'delivered', count(*) filter (where status = 'delivered'),
        'failed', count(*) filter (where status = 'failed'),
        'on_time', count(*) filter (where status = 'delivered'
                    and (delivered_at at time zone 'Asia/Tashkent')::date <= (scheduled_at at time zone 'Asia/Tashkent')::date),
        'cost', coalesce(sum(cost), 0),
        'install', count(*) filter (where install_required))
      from deliveries where company_id = p_company and scheduled_at >= t_from and scheduled_at < t_to),
    'by_driver', coalesce((
      select jsonb_agg(x order by x.delivered desc) from (
        select coalesce(m.full_name, 'Tayinlanmagan') as name,
               count(*) as planned,
               count(*) filter (where d.status = 'delivered') as delivered,
               count(*) filter (where d.status = 'failed') as failed,
               count(*) filter (where d.status = 'delivered'
                 and (d.delivered_at at time zone 'Asia/Tashkent')::date <= (d.scheduled_at at time zone 'Asia/Tashkent')::date) as on_time,
               coalesce(sum(d.cost), 0) as cost
        from deliveries d left join members m on m.id = d.driver_id
        where d.company_id = p_company and d.scheduled_at >= t_from and d.scheduled_at < t_to
        group by m.full_name) x), '[]'),
    'by_vehicle', coalesce((
      select jsonb_agg(x order by x.trips desc) from (
        select coalesce(v.name, 'Ko''rsatilmagan') as name, v.is_own,
               count(*) as trips, coalesce(sum(d.cost), 0) as cost
        from deliveries d left join vehicles v on v.id = d.vehicle_id
        where d.company_id = p_company and d.scheduled_at >= t_from and d.scheduled_at < t_to
        group by v.name, v.is_own) x), '[]'),
    'per_day', coalesce((
      select jsonb_object_agg(day, n) from (
        select ((scheduled_at at time zone 'Asia/Tashkent')::date)::text as day, count(*) as n
        from deliveries where company_id = p_company and scheduled_at >= t_from and scheduled_at < t_to
          and status <> 'failed'
        group by 1) x), '{}')
  );
end $$;
revoke execute on function logistics_report(uuid, date, date) from public, anon;
grant execute on function logistics_report(uuid, date, date) to authenticated;
