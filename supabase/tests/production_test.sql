-- 0004 sinovi: oldingi sinovlardan keyin (Otabek buyurtmasi zavodga yuborilgan)
\set ON_ERROR_STOP 1
select o.id as oid, o.number, f.portal_token as tok, o.factory_due - current_date as due_in
from orders o join factories f on f.id = o.factory_id where o.status = 'sent_to_factory' limit 1 \gset
\echo 'Buyurtma' :number '— zavod muddati' :due_in 'kun (avg_days bo''lmasa 14)'

-- Sotuvchi bosqich o'zgartira olmaydi
select as_user('00000000-0000-0000-0000-000000000002');
do $$ begin
  perform set_production_stage((select id from orders where status = 'sent_to_factory' limit 1), 'measure');
  raise notice 'XATO: sotuvchi bosqichni o''zgartirdi';
exception when others then raise notice 'OK: %', sqlerrm;
end $$;
-- portal funksiyasini to'g'ridan-to'g'ri chaqira olmaydi
do $$ begin
  perform portal_orders('x');
  raise notice 'XATO: authenticated portal_orders chaqirdi';
exception when insufficient_privilege then raise notice 'OK: portal_orders faqat serverdan';
end $$;
reset role;

-- Egasi: zamer
select as_user('00000000-0000-0000-0000-000000000001');
select set_production_stage(:'oid', 'measure', 'Zamer dushanba kuni');
select status from orders where id = :'oid';
reset role;

-- Zavod portali (server = superuser/service role)
\echo '--- Portal: noto''g''ri token'
do $$ begin perform portal_orders('aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'); raise notice 'XATO';
exception when others then raise notice 'OK: %', sqlerrm; end $$;
\echo '--- Portalda narx va mijoz bormi (ikkalasi f bo''lishi kerak):'
select portal_orders(:'tok')::text like '%sale_price%' as narx_bor,
       portal_orders(:'tok')::text like '%Otabek%' as mijoz_bor,
       jsonb_array_length(portal_orders(:'tok') -> 'orders') as buyurtmalar;
select portal_set_stage(:'tok', :'oid', 'cutting', 'Kesish boshlandi', 'c1/stages/a.jpg') is not null as ok1;
select portal_set_stage(:'tok', :'oid', 'cutting', 'Fasad keldi', 'c1/stages/b.jpg') is not null as ok2;
select stage, note, photos, changed_by_factory from order_stages where order_id = :'oid' and finished_at is null;
select portal_set_stage(:'tok', :'oid', 'ready', null, null) is not null as ok3;
select status as tayyordan_keyin from orders where id = :'oid';
select portal_set_stage(:'tok', :'oid', 'assembly', 'Eshik qiyshiq, qayta yig''ilyapti', null) is not null as ok4;
select status as qayta_ishlash from orders where id = :'oid';

-- B kompaniyaning zavodi A buyurtmasini o'zgartira olmaydi
select as_user('00000000-0000-0000-0000-000000000003');
insert into factories (company_id, name) select id, 'B zavodi' from companies where name = 'Boshqa Mebel';
reset role;
select portal_token as tok_b from factories where name = 'B zavodi' \gset
do $$ begin
  perform portal_set_stage((select portal_token from factories where name = 'B zavodi'),
                           (select id from orders where status = 'in_production' limit 1), 'ready');
  raise notice 'XATO: begona zavod buyurtmani o''zgartirdi';
exception when others then raise notice 'OK: %', sqlerrm;
end $$;

select as_user('00000000-0000-0000-0000-000000000001');
\echo '--- Doska (egasi):'
select number, status, factory_name, current_stage, days_in_stage, factory_days_left, items_summary from production_board;
reset role;
select as_user('00000000-0000-0000-0000-000000000002');
\echo '--- Doska (sotuvchi: o''z buyurtmasi, zavod nomi bo''sh):'
select number, factory_name, current_stage from production_board;
reset role;
