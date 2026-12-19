-- Lokal RLS sinovi (auth stub bilan). Supabase'da emas, toza Postgres'da ishlatiladi.
\set ON_ERROR_STOP 1
insert into auth.users values
  ('00000000-0000-0000-0000-000000000001'),  -- A egasi
  ('00000000-0000-0000-0000-000000000002'),  -- A sotuvchisi
  ('00000000-0000-0000-0000-000000000003');  -- B egasi

create or replace function as_user(u text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', u, false);
  execute 'set role authenticated';
end $$;
grant execute on function as_user(text) to authenticated;

-- 1. A egasi kompaniya ochadi
select as_user('00000000-0000-0000-0000-000000000001');
select create_company('Baraka Mebel', 'Akmal Egasi', '+998901112233') as cid \gset
reset role;

-- sotuvchini qo'shish (server action service role bilan qiladi — bu yerda superuser)
insert into members (company_id, user_id, full_name, role, permissions)
values (:'cid', '00000000-0000-0000-0000-000000000002', 'Sardor Sotuvchi', 'sales',
        array['leads.edit','orders.edit','money.view','money.edit']);

-- 2. Egasi zavod, mijoz, buyurtma, tannarx kiritadi
select as_user('00000000-0000-0000-0000-000000000001');
insert into factories (company_id, name) values (:'cid', 'Samarqand Mebel Zavodi') returning id as fid \gset
insert into customers (company_id, full_name, phone) values (:'cid', 'Dilnoza', '+998935554433') returning id as cust \gset
select id as sales_mid from members where full_name = 'Sardor Sotuvchi' \gset
insert into orders (company_id, customer_id, factory_id, manager_id, deadline)
values (:'cid', :'cust', :'fid', :'sales_mid', current_date + 2) returning id as oid, number \gset
\echo 'Buyurtma raqami:' :number
insert into order_items (company_id, order_id, title, width_mm, height_mm, material, color, qty, sale_price)
values (:'cid', :'oid', 'Oshxona mebeli', 3000, 2200, 'LDSP', 'oq', 1, 12000000) returning id as iid \gset
insert into order_item_costs (company_id, order_item_id, cost_price) values (:'cid', :'iid', 8500000);
update orders set status = 'confirmed' where id = :'oid';  -- qoralamaga to'lov olinmaydi (0005)
insert into payments (company_id, order_id, direction, kind, amount, method)
values (:'cid', :'oid', 'in', 'advance', 6000000, 'cash'),
       (:'cid', :'oid', 'out', 'factory', 4000000, 'transfer');
\echo '--- Egasi ko''radi (foyda bor bo''lishi kerak):'
select number, revenue, paid_by_customer, customer_debt, cost_total, factory_debt, profit from order_finance;
reset role;

-- 3. Sotuvchi: buyurtmani ko'radi, lekin tannarx va zavodga to'lovni EMAS
select as_user('00000000-0000-0000-0000-000000000002');
\echo '--- Sotuvchi ko''radi (cost_total, profit bo''sh bo''lishi kerak):'
select number, revenue, paid_by_customer, customer_debt, cost_total, factory_debt, profit from order_finance;
select count(*) as sotuvchi_tannarx_qatorlari from order_item_costs;
select count(*) as sotuvchi_korgan_tolovlar from payments;
select count(*) as sotuvchi_zavodlar from factories;
-- sotuvchi o'ziga ruxsat qo'sha olmasligi kerak
update members set permissions = array['costs.view'] where user_id = auth.uid();
select permissions as sotuvchi_ruxsatlari from members where user_id = auth.uid();
-- zavodga to'lov kirita olmasligi kerak
do $$ begin
  insert into payments (company_id, order_id, direction, kind, amount, method)
  select company_id, id, 'out', 'factory', 1, 'cash' from orders limit 1;
  raise notice 'XATO: sotuvchi zavodga to''lov kiritdi';
exception when insufficient_privilege then
  raise notice 'OK: sotuvchi zavodga to''lov kirita olmadi';
end $$;
reset role;

-- 4. B kompaniya egasi A'ning hech narsasini ko'rmaydi
select as_user('00000000-0000-0000-0000-000000000003');
select create_company('Boshqa Mebel', 'Bek') as cid_b \gset
\echo '--- B egasi (hammasi 0 bo''lishi kerak):'
select (select count(*) from orders) orders, (select count(*) from customers) customers,
       (select count(*) from members where company_id = :'cid') a_members,
       (select count(*) from activity_log) a_log;
reset role;

-- 5. Jurnal yozildimi, o'chirib bo'ladimi
select as_user('00000000-0000-0000-0000-000000000001');
select entity, action, count(*) from activity_log group by 1, 2 order by 1, 2;
delete from activity_log;
select count(*) as ochirishdan_keyin_jurnal from activity_log;
-- oxirgi egani tushirib bo'lmaydi
do $$ begin
  update members set role = 'sales' where user_id = auth.uid();
  raise notice 'XATO: oxirgi egasi tushirildi';
exception when others then
  raise notice 'OK: %', sqlerrm;
end $$;
select number, days_left from late_orders;
reset role;
