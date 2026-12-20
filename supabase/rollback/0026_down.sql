-- 0026 orqaga qaytarish (0025 enum qiymatlari qoladi — Postgres ularni o'chirmaydi; ishlatilmasa zarari yo'q)
drop function if exists logistics_report(uuid, date, date);
drop trigger if exists deliveries_check_refs on deliveries;
drop function if exists deliveries_check_refs();
alter table deliveries drop column if exists vehicle_id, drop column if exists installer_id, drop column if exists install_required;
drop table if exists vehicles;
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
  if not has_perm(p.company_id, 'factories.edit') then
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
  if not has_perm(p.company_id, 'factories.edit') then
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

update members set permissions = array_remove(permissions, 'stock.edit') where 'stock.edit' = any(permissions);
delete from permissions where key = 'stock.edit';
