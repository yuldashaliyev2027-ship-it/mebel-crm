-- =====================================================================
-- 0022: IBRAT BUSINESS OS — 2-bosqich: katalog va kichik ombor
--   * Mahsulot kartasi: SKU (avtomatik), shtrix-kod, brend, tavsif, o'lchamlar,
--     material, rang variantlari, video, kafolat, buyurtma/ombor rejimi, minimal qoldiq
--   * Ombor (ko'rgazma zali, sklad): kirim, chiqim, rezerv, ko'chirish, inventarizatsiya.
--     Harakatlar o'chirilmaydi va tahrirlanmaydi — qoldiq har doim tarixdan hisoblanadi.
--   * stock_levels / product_stock: qoldiq, rezerv, mavjud, kam qolgan, qoldiq qiymati
-- Hech narsa o'chmaydi. Buyurtma asosidagi mahsulotlar avvalgidek ishlaydi.
-- =====================================================================

alter table products
  add column if not exists sku             text,
  add column if not exists barcode         text,
  add column if not exists brand           text,
  add column if not exists description     text,
  add column if not exists width_mm        integer check (width_mm > 0),
  add column if not exists height_mm       integer check (height_mm > 0),
  add column if not exists depth_mm        integer check (depth_mm > 0),
  add column if not exists material        text,
  add column if not exists colors          text[] not null default '{}',
  add column if not exists video_url       text check (video_url is null or video_url ~ '^https?://'),
  add column if not exists warranty_months integer check (warranty_months >= 0),
  add column if not exists stock_mode      text not null default 'made_to_order'
                                           check (stock_mode in ('made_to_order', 'stock')),
  add column if not exists min_stock       integer not null default 0 check (min_stock >= 0),
  add column if not exists updated_at      timestamptz not null default now();

create unique index if not exists products_company_sku_uidx on products (company_id, upper(sku)) where sku is not null;
create unique index if not exists products_company_barcode_uidx on products (company_id, barcode) where barcode is not null;

drop trigger if exists products_touch on products;
create trigger products_touch before update on products for each row execute function touch_updated_at();

-- SKU bo'sh bo'lsa: kategoriyaning 3 harfi + tartib raqami (OSH-0001)
create or replace function products_set_sku()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  pref text;
  n    int;
begin
  new.sku := nullif(upper(trim(coalesce(new.sku, ''))), '');
  new.barcode := nullif(regexp_replace(coalesce(new.barcode, ''), '\s', '', 'g'), '');
  if new.sku is null then
    pref := upper(left(regexp_replace(translate(coalesce(new.category, 'MAH'), 'ʻʼ''`', ''), '[^[:alpha:]]', '', 'g'), 3));
    if length(pref) < 2 then pref := 'MAH'; end if;
    select coalesce(max(nullif(substring(sku from '^' || pref || '-(\d+)$'), '')::int), 0) + 1 into n
    from products where company_id = new.company_id and sku like pref || '-%';
    new.sku := pref || '-' || lpad(n::text, 4, '0');
  end if;
  return new;
end $$;
drop trigger if exists products_set_sku on products;
create trigger products_set_sku before insert or update of sku, barcode on products
  for each row execute function products_set_sku();

-- Mavjud mahsulotlarga SKU (bittadan — har biri oldingisini ko'rsin)
do $$
declare r record;
begin
  for r in select id from products where sku is null order by created_at loop
    update products set sku = null where id = r.id;
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- Omborlar
-- ---------------------------------------------------------------------
create table if not exists warehouses (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null references companies(id) on delete cascade,
  name        text not null check (length(trim(name)) >= 2),
  address     text,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  unique (company_id, name)
);
alter table warehouses enable row level security;
create policy "omborlar: ko'rish" on warehouses for select to authenticated using (is_member(company_id));
create policy "omborlar: yozish" on warehouses for all to authenticated
  using (has_perm(company_id, 'factories.edit')) with check (has_perm(company_id, 'factories.edit'));

do $$ begin
  create type stock_move_kind as enum ('in', 'out', 'reserve', 'unreserve', 'transfer_out', 'transfer_in', 'adjust');
exception when duplicate_object then null; end $$;

create table if not exists stock_movements (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null references companies(id) on delete cascade,
  product_id    uuid not null references products(id) on delete restrict,
  warehouse_id  uuid not null references warehouses(id) on delete restrict,
  kind          stock_move_kind not null,
  qty           integer not null check (qty <> 0),       -- adjust: +/−, boshqalar: musbat
  unit_cost     bigint check (unit_cost >= 0),           -- kirimda (qoldiq qiymati uchun)
  order_id      uuid references orders(id) on delete set null,
  transfer_id   uuid,                                     -- ko'chirishning ikki yozuvi
  note          text,
  created_by    uuid references members(id) on delete set null,
  created_at    timestamptz not null default now(),
  check (kind = 'adjust' or qty > 0)
);
create index if not exists stock_movements_product_idx on stock_movements (company_id, product_id, warehouse_id);
create index if not exists stock_movements_created_idx on stock_movements (company_id, created_at desc);
alter table stock_movements enable row level security;
create policy "ombor harakatlari: ko'rish" on stock_movements for select to authenticated using (is_member(company_id));
-- Yozish faqat stock_move() orqali (security definer); to'g'ridan-to'g'ri insert/update/delete yo'q

-- ---------------------------------------------------------------------
-- Qoldiqlar
-- ---------------------------------------------------------------------
create or replace view stock_levels with (security_invoker = true) as
select m.company_id, m.product_id, m.warehouse_id,
       sum(case when m.kind in ('in', 'transfer_in') then m.qty
                when m.kind in ('out', 'transfer_out') then -m.qty
                when m.kind = 'adjust' then m.qty else 0 end)::int as on_hand,
       sum(case when m.kind = 'reserve' then m.qty when m.kind = 'unreserve' then -m.qty else 0 end)::int as reserved
from stock_movements m
group by m.company_id, m.product_id, m.warehouse_id;
grant select on stock_levels to authenticated;

create or replace view product_stock with (security_invoker = true) as
select p.id as product_id, p.company_id, p.stock_mode, p.min_stock,
       coalesce(sum(s.on_hand), 0)::int  as on_hand,
       coalesce(sum(s.reserved), 0)::int as reserved,
       (coalesce(sum(s.on_hand), 0) - coalesce(sum(s.reserved), 0))::int as available,
       (p.stock_mode = 'stock' and coalesce(sum(s.on_hand), 0) - coalesce(sum(s.reserved), 0) <= p.min_stock) as low_stock,
       -- qoldiq qiymati: tannarx (costs.view bo'lmasa product_costs ko'rinmaydi → NULL)
       (select c.cost_price from product_costs c where c.product_id = p.id) * coalesce(sum(s.on_hand), 0) as stock_value
from products p
left join stock_levels s on s.product_id = p.id
group by p.id;
grant select on product_stock to authenticated;

-- ---------------------------------------------------------------------
-- Harakat: kirim / chiqim / rezerv / rezervni bekor qilish / inventarizatsiya
-- p_qty: inventarizatsiyada — sanalgan haqiqiy son (farq avtomatik yoziladi)
-- ---------------------------------------------------------------------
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

revoke execute on function stock_move(uuid, uuid, stock_move_kind, integer, text, uuid, bigint) from public, anon;
grant execute on function stock_move(uuid, uuid, stock_move_kind, integer, text, uuid, bigint) to authenticated;
revoke execute on function stock_transfer(uuid, uuid, uuid, integer, text) from public, anon;
grant execute on function stock_transfer(uuid, uuid, uuid, integer, text) to authenticated;

-- Jurnalga yozish (mavjud log_activity)
drop trigger if exists warehouses_log on warehouses;
create trigger warehouses_log after insert or update or delete on warehouses
  for each row execute function log_activity();
drop trigger if exists stock_movements_log on stock_movements;
create trigger stock_movements_log after insert on stock_movements
  for each row execute function log_activity();

-- Mahsulot rasmlari: order-files bucket'ida <company>/products/... — katalog tahrirlovchisi ham yuklay oladi
do $$
begin
  if exists (select 1 from information_schema.schemata where schema_name = 'storage') then
    execute $p$ drop policy if exists "mahsulot rasmlari: yuklash" on storage.objects $p$;
    execute $p$
      create policy "mahsulot rasmlari: yuklash" on storage.objects
        for insert to authenticated
        with check (bucket_id = 'order-files' and (storage.foldername(name))[2] = 'products'
          and public.has_perm(public.try_uuid((storage.foldername(name))[1]), 'factories.edit'))
    $p$;
  end if;
end $$;
