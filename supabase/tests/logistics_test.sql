-- 0025/0026 sinovi: omborchi ruxsati, transport, logistika hisoboti.
\set ON_ERROR_STOP 1
insert into auth.users values ('00000000-0000-0000-0000-000000000026');
select as_user('00000000-0000-0000-0000-000000000001');
select create_company('Logistika Test', 'Lg Egasi', '+998901112626') as cid \gset
reset role;
insert into members (company_id, user_id, full_name, role, permissions)
values (:'cid', '00000000-0000-0000-0000-000000000026', 'Omborchi Olim', 'warehouse', '{stock.edit}') returning id as wh_member \gset
select as_user('00000000-0000-0000-0000-000000000001');

-- 1) Omborchi: kirim qila oladi, mahsulotni tahrirlay olmaydi
insert into products (company_id, name, category, base_price) values (:'cid', 'Shkaf Lg', 'Shkaf', 3000000) returning id as p1 \gset
insert into warehouses (company_id, name) values (:'cid', 'Sklad Lg') returning id as w1 \gset
reset role;
select as_user('00000000-0000-0000-0000-000000000026');
select case when stock_move(:'p1', :'w1', 'in', 3) is not null then 'OK: omborchi kirim qildi (stock.edit)' end;
update products set base_price = 1 where id = :'p1';
select case when base_price = 3000000 then 'OK: omborchi narxni o''zgartira olmadi' else 'XATO: narx o''zgardi' end
from products where id = :'p1';
reset role;

-- 2) Transport va yetkazish
reset role;
insert into vehicles (company_id, name) select id, 'Begona mashina' from companies where name = 'Baraka Mebel';
select as_user('00000000-0000-0000-0000-000000000001');
insert into vehicles (company_id, name, plate) values (:'cid', 'Isuzu', '01 A 123 BC') returning id as v1 \gset
insert into factories (company_id, name) values (:'cid', 'Lg Zavod') returning id as fid \gset
insert into customers (company_id, full_name, phone) values (:'cid', 'Lg Mijoz', '+998935552626') returning id as cust \gset
insert into orders (company_id, customer_id, factory_id) values (:'cid', :'cust', :'fid') returning id as o1 \gset
insert into order_items (company_id, order_id, title, qty, sale_price) values (:'cid', :'o1', 'Shkaf', 1, 3000000);
update orders set status = 'confirmed' where id = :'o1';
update orders set status = 'sent_to_factory' where id = :'o1';
update orders set status = 'in_production' where id = :'o1';
update orders set status = 'ready' where id = :'o1';
insert into deliveries (company_id, order_id, scheduled_at, cost, vehicle_id, installer_id, install_required)
values (:'cid', :'o1', now(), 250000, :'v1', :'wh_member', true) returning id as d1 \gset
select case when (logistics_report(:'cid', (now() at time zone 'Asia/Tashkent')::date, (now() at time zone 'Asia/Tashkent')::date)
                  -> 'totals' ->> 'install')::int = 1 then 'OK: yetkazish o''rnatish bilan rejalandi' else 'XATO' end;
do $$ begin
  update deliveries set vehicle_id = (select id from vehicles where name = 'Begona mashina')
  where company_id = (select id from companies where name = 'Logistika Test');
  raise notice 'XATO: begona transport qabul qilindi';
exception when others then raise notice 'OK: begona transport — %', sqlerrm; end $$;
select set_delivery_status(:'d1', 'on_the_way');
select set_delivery_status(:'d1', 'delivered', null, 'x/delivery/2.jpg', 3000000, 'cash');
select logistics_report(:'cid', (now() at time zone 'Asia/Tashkent')::date, (now() at time zone 'Asia/Tashkent')::date) as lr \gset
select case when (:'lr'::jsonb -> 'totals' ->> 'delivered')::int = 1 and (:'lr'::jsonb -> 'totals' ->> 'on_time')::int = 1
             and (:'lr'::jsonb -> 'totals' ->> 'cost')::int = 250000
             and :'lr'::jsonb -> 'by_vehicle' -> 0 ->> 'name' = 'Isuzu'
            then 'OK: logistika hisoboti — 1 ta vaqtida, Isuzu, 250 ming' else 'XATO: ' || :'lr' end;
reset role;

-- 3) Omborchi logistika hisobotini ko'rolmaydi
select as_user('00000000-0000-0000-0000-000000000026');
do $$ begin
  perform logistics_report((select company_id from members where full_name = 'Omborchi Olim'), current_date, current_date);
  raise notice 'XATO: omborchi logistikani ko''rdi';
exception when insufficient_privilege then raise notice 'OK: omborchi logistika hisobotini ko''rolmaydi'; end $$;
reset role;
