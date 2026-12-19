-- 0017 sinovi: moliya formulalari, tasdiqlanmagan avans, muddat xavfi, test yozuvlar.
-- Boshqa testlardan keyin (Baraka Mebel kompaniyasi, egasi ...0001) ishlaydi.
\set ON_ERROR_STOP 1
select id as cid from companies where name = 'Baraka Mebel' \gset
select id as fid from factories where company_id = :'cid' limit 1 \gset

-- toza muhit: shu oy uchun avvalgi testlar qoldirgan yozuvlarni hisobga olmaslik uchun alohida kompaniya
select as_user('00000000-0000-0000-0000-000000000001');
select create_company('Moliya Test', 'Moliya Egasi', '+998901110000') as cid \gset
insert into factories (company_id, name) values (:'cid', 'Test Zavod') returning id as fid \gset
insert into customers (company_id, full_name, phone) values (:'cid', 'Mijoz F', '+998935550001') returning id as cust \gset

-- 1) 1 so'mlik tannarx rad etiladi
insert into orders (company_id, customer_id, factory_id, deadline) values (:'cid', :'cust', :'fid', current_date + 10)
returning id as o1 \gset
insert into order_items (company_id, order_id, title, qty, sale_price) values (:'cid', :'o1', 'Shkaf', 1, 10000000) returning id as i1 \gset
insert into order_items (company_id, order_id, title, qty, sale_price) values (:'cid', :'o1', 'Stol', 2, 1000000) returning id as i2 \gset
do $$ begin
  insert into order_item_costs (order_item_id, company_id, cost_price)
  select id, company_id, 1 from order_items where title = 'Shkaf' and company_id = (select id from companies where name = 'Moliya Test');
  raise notice 'XATO: 1 so''mlik tannarx qabul qilindi';
exception when check_violation then raise notice 'OK: %', sqlerrm; end $$;

-- 2) Tannarx qisman — foyda NULL, cost_missing = 1
insert into order_item_costs (order_item_id, company_id, cost_price) values (:'i1', :'cid', 7000000);
select case when profit is null and cost_missing = 1 and cost_total is null
            then 'OK: qisman tannarx — foyda ishonchsiz (NULL)'
            else 'XATO: qisman tannarxda foyda ' || coalesce(profit::text, 'null') end as t2
from order_finance where order_id = :'o1';

-- 3) To'liq tannarx: foyda = (10 000 000 + 2×1 000 000) − (7 000 000 + 2×600 000) − yetkazish 0
insert into order_item_costs (order_item_id, company_id, cost_price) values (:'i2', :'cid', 600000);
select case when profit = 3800000 and cost_missing = 0 then 'OK: yalpi foyda 3 800 000'
            else 'XATO: foyda ' || coalesce(profit::text, 'null') end as t3
from order_finance where order_id = :'o1';

-- 4) Tashqi avans tasdiqlanmagan: kassaga tushmaydi, qarz kamaymaydi
update orders set expected_advance = 500000, status = 'confirmed' where id = :'o1';
select case when paid_by_customer = 0 and customer_debt = 12000000 and advance_unconfirmed = 500000
            then 'OK: tasdiqlanmagan avans kirim qilinmadi'
            else 'XATO: avans ' || paid_by_customer || '/' || advance_unconfirmed end as t4
from order_finance where order_id = :'o1';
insert into payments (company_id, order_id, direction, kind, amount, method)
values (:'cid', :'o1', 'in', 'advance', 200000, 'card');
select case when paid_by_customer = 200000 and advance_unconfirmed = 300000
            then 'OK: tasdiqlangan qism kirim, qolgani kutilmoqda'
            else 'XATO: ' || paid_by_customer || '/' || advance_unconfirmed end as t4b
from order_finance where order_id = :'o1';

-- 5) Muddat xavfi: zavod muddati mijoz muddatidan kech
update orders set status = 'sent_to_factory' where id = :'o1';
update orders set factory_due = deadline + 5 where id = :'o1';
select case when count(*) = 1 and bool_and(factory_after_deadline) then 'OK: zavod muddati kech — xavf'
            else 'XATO: late_orders ' || count(*) end as t5
from late_orders where id = :'o1';

-- 6) Daromad faqat topshirilganda tan olinadi
select (dashboard_data(:'cid') -> 'kpi' ->> 'profit')::numeric as profit_before \gset
select case when :profit_before = 0 then 'OK: topshirilmagan buyurtma foydasi oylik foydaga kirmadi'
            else 'XATO: tan olinmagan foyda ' || :profit_before end as t6;
reset role;
update orders set status = 'in_production' where id = :'o1';
update orders set status = 'ready' where id = :'o1';
update orders set status = 'delivered' where id = :'o1';
select as_user('00000000-0000-0000-0000-000000000001');
select case when delivered_at is not null and recognized then 'OK: delivered_at qo''yildi'
            else 'XATO: delivered_at bo''sh' end as t6b
from order_finance where order_id = :'o1';

-- 7) Sof foyda = yalpi − operatsion xarajat
insert into payments (company_id, direction, kind, amount, method, note)
values (:'cid', 'out', 'other', 800000, 'cash', 'Ijara');
select dashboard_data(:'cid') -> 'kpi' as kpi \gset
select case when (:'kpi'::jsonb ->> 'profit')::numeric = 3800000
             and (:'kpi'::jsonb ->> 'expenses')::numeric = 800000
             and (:'kpi'::jsonb ->> 'net_profit')::numeric = 3000000
            then 'OK: sof foyda 3 000 000'
            else 'XATO: kpi ' || :'kpi' end as t7;

-- 8) Tannarxi yo'q topshirilgan buyurtma bo'lsa — sof foyda NULL
insert into orders (company_id, customer_id, factory_id, deadline) values (:'cid', :'cust', :'fid', current_date + 10)
returning id as o2 \gset
insert into order_items (company_id, order_id, title, qty, sale_price) values (:'cid', :'o2', 'Divan', 1, 5000000);
reset role;
update orders set status = 'confirmed' where id = :'o2';
update orders set status = 'sent_to_factory' where id = :'o2';
update orders set status = 'in_production' where id = :'o2';
update orders set status = 'ready' where id = :'o2';
update orders set status = 'delivered' where id = :'o2';
select as_user('00000000-0000-0000-0000-000000000001');
select dashboard_data(:'cid') -> 'kpi' as kpi \gset
select case when (:'kpi'::jsonb ->> 'net_profit') is null and (:'kpi'::jsonb ->> 'profit_missing')::int = 1
            then 'OK: tannarx yo''q — sof foyda ishonchsiz deb ko''rsatilmadi'
            else 'XATO: kpi ' || :'kpi' end as t8;

-- 9) TEST lid hisobotga kirmaydi
insert into leads (company_id, full_name, phone, source) values (:'cid', 'TEST — sinov', '+998900000001', 'other');
insert into leads (company_id, full_name, phone, source) values (:'cid', 'Haqiqiy Mijoz', '+998900000002', 'other');
select case when (dashboard_data(:'cid') -> 'kpi' ->> 'leads')::int = 1
             and (select is_test from leads where full_name = 'TEST — sinov')
            then 'OK: test lid belgilandi va hisobotdan chiqarildi'
            else 'XATO: test lid hisobotda' end as t9;
reset role;

-- 10) Izohdagi avansni ajratib olish (U+00A0 bo'shliq bilan)
select case when nullif(regexp_replace(substring(('Mebel Market buyurtmasi №1 · avans 475' || chr(160) || '000 so''m')
                 from 'avans ([0-9 ' || chr(160) || chr(8239) || ']+) so'), '\D', '', 'g'), '')::bigint = 475000
            then 'OK: izohdagi avans 475 000 aniqlandi' else 'XATO: avans regex' end as t10;
