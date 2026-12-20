-- 0005 sinovi: oldingi sinovlardan keyin
\set ON_ERROR_STOP 1
select id as cid from companies where name = 'Baraka Mebel' \gset
select id as oid, number from orders where status = 'in_production' limit 1 \gset
insert into auth.users values ('00000000-0000-0000-0000-000000000004');
insert into members (company_id, user_id, full_name, role) values (:'cid', '00000000-0000-0000-0000-000000000004', 'Rustam Haydovchi', 'driver')
returning id as drv \gset

select as_user('00000000-0000-0000-0000-000000000001');
\echo 'Buyurtma' :number
insert into payments (company_id, order_id, direction, kind, amount, method) values (:'cid', :'oid', 'in', 'advance', 10000000, 'card')
returning id as p1 \gset
do $$ begin
  insert into payments (company_id, order_id, direction, kind, amount, method)
  select company_id, id, 'in', 'balance', 20000000, 'cash' from orders where status = 'in_production' limit 1;
  raise notice 'XATO: ortiqcha to''lov o''tdi';
exception when others then raise notice 'OK: %', sqlerrm; end $$;
do $$ begin
  delete from payments where kind = 'advance';
  if found then raise notice 'XATO: to''lov o''chirildi'; else raise notice 'OK: to''lovni o''chirib bo''lmaydi (0 qator)'; end if;
end $$;
select void_payment(:'p1', 'Kartadan qaytdi');
select customer_debt as bekor_qilingandan_keyin_qarz from order_finance where order_id = :'oid';
insert into payments (company_id, order_id, direction, kind, amount, method) values (:'cid', :'oid', 'in', 'advance', 10000000, 'cash');
select set_production_stage(:'oid', 'ready');
-- 0021: zavod "Tayyor" → sifat nazorati; xodim tekshirib "Tayyor" qiladi
select case when status = 'quality_check' then 'OK: zavod tayyor dedi — sifat nazorati' else 'XATO: ' || status end from orders where id = :'oid';
update orders set status = 'ready' where id = :'oid';
insert into deliveries (company_id, order_id, driver_id, scheduled_at, cost)
values (:'cid', :'oid', :'drv', now() + interval '2 hours', 300000) returning id as did \gset
do $$ begin
  insert into deliveries (company_id, order_id, scheduled_at)
  select company_id, id, now() from orders where status = 'ready' limit 1;
  raise notice 'XATO: ikkinchi yetkazish';
exception when others then raise notice 'OK: %', sqlerrm; end $$;
reset role;

select as_user('00000000-0000-0000-0000-000000000004');
\echo '--- Haydovchi ro''yxati (olinadigan summa 11 mln, telefon ko''rinadi):'
select number, customer_name, customer_phone, address, items_summary, to_collect, cost
from my_deliveries(:'cid', current_date - 1, current_date + 1);
select count(*) as haydovchi_korgan_tolovlar from payments;
select set_delivery_status(:'did', 'on_the_way');
select status as yolda from orders where id = :'oid';
do $$ begin
  perform set_delivery_status((select id from deliveries where status = 'on_the_way' limit 1), 'delivered');
  raise notice 'XATO: rasmsiz topshirildi';
exception when others then raise notice 'OK: %', sqlerrm; end $$;
do $$ begin
  perform set_delivery_status((select id from deliveries where status = 'on_the_way' limit 1), 'delivered', null, 'x/delivery/1.jpg', 12000000);
  raise notice 'XATO: qarzdan ko''p naqd olindi';
exception when others then raise notice 'OK: %', sqlerrm; end $$;
select status as hali_yolda from deliveries where id = :'did';
select set_delivery_status(:'did', 'delivered', 'Ikkinchi qavat', 'x/delivery/1.jpg', 11000000, 'cash');
reset role;

select as_user('00000000-0000-0000-0000-000000000001');
select status as buyurtma_holati from orders where id = :'oid';
select revenue, paid_by_customer, customer_debt, cost_total, delivery_cost, profit from order_finance where order_id = :'oid';
select id as p_last from payments where note = 'Yetkazishda olindi' \gset
select void_payment(:'p_last', 'Haydovchi pulni topshirmadi');
select status as void_dan_keyin from orders where id = :'oid';
\echo '--- Qarzdorlar:'
select number, customer_name, customer_debt from debtors;
reset role;

select as_user('00000000-0000-0000-0000-000000000002');
do $$ begin
  insert into deliveries (company_id, order_id, scheduled_at)
  select company_id, id, now() from orders limit 1;
  raise notice 'XATO: sotuvchi yetkazish rejaladi';
exception when others then raise notice 'OK: sotuvchi yetkazish rejalay olmaydi'; end $$;
reset role;
