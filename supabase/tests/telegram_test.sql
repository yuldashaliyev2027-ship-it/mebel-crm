-- 0006 sinovi: oldingi sinovlardan keyin
\set ON_ERROR_STOP 1
select id as cid from companies where name = 'Baraka Mebel' \gset
select telegram_link_code as ccode from customers where full_name = 'Otabek' \gset
select telegram_link_code as scode from members where full_name = 'Sardor Sotuvchi' \gset
select telegram_link_code as ocode from members where full_name = 'Akmal Egasi' \gset
select telegram_link_code as dcode from members where full_name = 'Rustam Haydovchi' \gset

\echo '--- Ulash:'
select telegram_link('c_' || :'ccode', 1001) as mijoz;
select telegram_link('m_' || :'scode', 2002) as sotuvchi;
select telegram_link('m_' || :'ocode', 3003) as egasi;
select telegram_link('m_' || :'dcode', 4004) as haydovchi;
select telegram_link('c_notogri', 9) as notogri;
\echo '--- Mijoz botda "Buyurtmalarim":'
select telegram_customer_status(1001);

delete from notifications;
-- Egasi yangi buyurtma: Otabek, 5 mln, tasdiqlash, zavodga, bosqich, to'lov, tayyor, yetkazish
select as_user('00000000-0000-0000-0000-000000000001');
select id as fid from factories where name = 'Samarqand Mebel Zavodi' \gset
select id as drv from members where full_name = 'Rustam Haydovchi' \gset
select save_order(jsonb_build_object('company_id', :'cid',
  'customer', jsonb_build_object('id', (select id from customers where full_name = 'Otabek')),
  'factory_id', :'fid', 'deadline', (current_date + 10)::text,
  'items', '[{"title":"Shkaf-kupe","qty":1,"sale_price":5000000,"cost_price":3000000}]'::jsonb)) as oid \gset
update orders set status = 'confirmed' where id = :'oid';
update orders set status = 'sent_to_factory' where id = :'oid';
select set_production_stage(:'oid', 'cutting');
insert into payments (company_id, order_id, direction, kind, amount, method) values (:'cid', :'oid', 'in', 'advance', 2000000, 'cash');
select set_production_stage(:'oid', 'ready');
-- 0021: zavod "Tayyor" → sifat nazorati; xodim tekshirib "Tayyor" qiladi
select case when status = 'quality_check' then 'OK: zavod tayyor dedi — sifat nazorati' else 'XATO: ' || status end from orders where id = :'oid';
update orders set status = 'ready' where id = :'oid';
insert into deliveries (company_id, order_id, driver_id, scheduled_at) values (:'cid', :'oid', :'drv', now() + interval '1 day');
-- Egasi lidni sotuvchiga biriktiradi
insert into leads (company_id, full_name, phone, interest, assigned_to)
values (:'cid', 'Nodira', '+998901110000', 'Bolalar xonasi', (select id from members where full_name = 'Sardor Sotuvchi'));
reset role;

\echo '--- Navbatdagi xabarlar:'
select chat_id, kind, replace(text, E'\n', ' | ') as text from notifications order by id;

\echo '--- Sotuvchi notifications jadvalini o''qiy olmaydi (0):'
select as_user('00000000-0000-0000-0000-000000000002');
select count(*) from notifications;
do $$ begin perform claim_notifications(10); raise notice 'XATO';
exception when insufficient_privilege then raise notice 'OK: claim faqat serverdan'; end $$;
do $$ begin perform report_month((select company_id from members where user_id = auth.uid()), current_date); raise notice 'XATO';
exception when others then raise notice 'OK: sotuvchi hisobotni ko''rmaydi — %', sqlerrm; end $$;
reset role;

\echo '--- Yuborish sikli:'
select count(*) as band_qilindi from claim_notifications(100);
select finish_notification(id, true) from notifications where status = 'sending' and chat_id <> 2002;
select finish_notification(id, false, 'chat not found') from notifications where status = 'sending';
select status, count(*) from notifications group by 1 order by 1;

\echo '--- Ertalabki xulosa:'
select queue_daily_digest() as yuborildi;
select chat_id, replace(text, E'\n', ' | ') from notifications where kind = 'digest';

select as_user('00000000-0000-0000-0000-000000000001');
\echo '--- Oylik hisobot (egasi):'
select jsonb_pretty(report_month(:'cid', current_date));
reset role;
