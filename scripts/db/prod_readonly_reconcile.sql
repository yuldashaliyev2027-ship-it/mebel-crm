-- FAQAT O'QISH. Production'da TEST/real aralashuvini tekshirish (0042 qo'llashdan OLDIN va KEYIN).
-- Hech narsa o'zgartirmaydi. Ishga tushirish — Boss ruxsati bilan.
begin read only;
-- 1. TEST lid real mijozga bog'langan
select l.id as lead_id, l.company_id, c.id as customer_id from leads l join customers c on c.id = l.customer_id
where l.is_test and not c.is_test;
-- 2. Real lid TEST mijozga bog'langan
select l.id as lead_id, c.id as customer_id from leads l join customers c on c.id = l.customer_id
where not l.is_test and c.is_test;
-- 3. TEST mijozning real buyurtmasi / real mijozning TEST buyurtmasi
select o.id, o.is_test as order_test, c.is_test as customer_test from orders o join customers c on c.id = o.customer_id
where o.is_test <> c.is_test;
-- 4. TEST buyurtmalardagi to'lovlar (0042 dan keyin is_test=true bo'lishi kerak)
select p.id, p.amount, p.direction, p.kind, o.is_test as order_test,
       case when exists (select 1 from information_schema.columns where table_name = 'payments' and column_name = 'is_test') then 'ustun bor' else 'ustun yo''q (0042 oldin)' end as holat
from payments p join orders o on o.id = p.order_id where o.is_test;
-- 5. Sanoq
select (select count(*) from leads where is_test) as leads_test, (select count(*) from leads) as leads_all,
       (select count(*) from orders where is_test) as orders_test, (select count(*) from orders) as orders_all;
rollback;
