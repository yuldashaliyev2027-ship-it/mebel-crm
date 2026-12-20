-- 0024 sinovi: zavod reytingi va portal havolasi muddati.
\set ON_ERROR_STOP 1
select as_user('00000000-0000-0000-0000-000000000001');
select create_company('Zavod Test', 'Z Egasi', '+998901119999') as cid \gset
insert into factories (company_id, name, rating) values (:'cid', 'Tez Zavod', 4) returning id as fid, portal_token as tok \gset
insert into customers (company_id, full_name, phone) values (:'cid', 'Z Mijoz', '+998935559999') returning id as cust \gset

-- 3 ta buyurtma: 1) vaqtida, 2) kechikkan, 3) sifat nazoratidan qaytgan
do $$
declare
  c uuid := (select id from companies where name = 'Zavod Test');
  f uuid := (select id from factories where name = 'Tez Zavod');
  cu uuid := (select id from customers where full_name = 'Z Mijoz');
  o uuid;
  i int;
begin
  for i in 1..3 loop
    insert into orders (company_id, customer_id, factory_id) values (c, cu, f) returning id into o;
    insert into order_items (company_id, order_id, title, qty, sale_price) values (c, o, 'Shkaf ' || i, 1, 5000000);
    update orders set status = 'confirmed' where id = o;
    update orders set status = 'sent_to_factory' where id = o;
    perform set_production_stage(o, 'cutting');
    if i = 2 then update orders set factory_due = (now() at time zone 'Asia/Tashkent')::date - 3 where id = o; end if;
    perform set_production_stage(o, 'ready');
    if i = 3 then
      perform set_production_stage(o, 'finishing');   -- sifat nazoratidan qaytdi
      perform set_production_stage(o, 'ready');
    end if;
  end loop;
end $$;

select name, done, on_time, with_due, on_time_pct, rework_pct, avg_delay_days, score from factory_scorecard where factory_id = :'fid';
select case when done = 3 and on_time = 2 and on_time_pct = 67 and reworked = 1 and avg_delay_days = 3
            then 'OK: reyting — 3 bajarilgan, 2 vaqtida (67%), 1 qayta ishlangan, kechikish 3 kun' else 'XATO: reyting' end
from factory_scorecard where factory_id = :'fid';
-- ball: 2/3×50 + (1−1/3)×30 + 4/5×20 = 33.3 + 20 + 16 = 69
select case when score = 69 then 'OK: ball 69/100' else 'XATO: ball ' || coalesce(score::text, 'null') end
from factory_scorecard where factory_id = :'fid';
reset role;

-- Portal: ishlaydi → muddati o'tsa ishlamaydi → yangi havola 90 kun
select case when (portal_orders(:'tok') -> 'factory' ->> 'name') = 'Tez Zavod' then 'OK: portal ishlaydi' else 'XATO' end;
update factories set portal_expires_at = now() - interval '1 minute' where id = :'fid';
do $$ begin
  perform portal_orders((select portal_token from factories where name = 'Tez Zavod'));
  raise notice 'XATO: muddati o''tgan havola ishladi';
exception when others then raise notice 'OK: %', sqlerrm; end $$;
update factories set portal_token = encode(extensions.gen_random_bytes(18), 'hex') where id = :'fid';
select case when portal_expires_at > now() + interval '89 days' then 'OK: yangi havola 90 kunlik' else 'XATO: muddat' end
from factories where id = :'fid';
select case when not exists (select 1 from factories where portal_token = :'tok') then 'OK: eski havola yopildi' else 'XATO: eski havola' end;

-- production_board ustunlari saqlangan
select case when count(*) >= 0 then 'OK: production_board ishlaydi' end from production_board;
