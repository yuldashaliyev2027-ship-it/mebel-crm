-- scripts/db/fixes/test_links_*.sql: TEST buyurtma/lid ↔ REAL mijoz bog'lanishini tuzatish.
-- Prod holati simulyatsiya qilinadi (0042 gacha yaratilgan xato bog'lanish → triggerlar vaqtincha o'chiriladi).
\set ON_ERROR_STOP 1
create or replace function _assert(cond boolean, msg text) returns void language plpgsql as $$
begin
  if cond is distinct from true then raise exception 'XATO: %', msg; end if;
  raise notice 'OK: %', msg;
end $$;
create or replace function as_user(u text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', u, false);
  execute 'set role authenticated';
end $$;
grant execute on function as_user(text) to authenticated;

insert into auth.users values ('00000000-0000-0000-0000-0000000005f1') on conflict do nothing;
select as_user('00000000-0000-0000-0000-0000000005f1');
select create_company('Link Fix Mebel', 'LF Boss', '+998900005f01') as cid \gset
reset role;

insert into customers (company_id, full_name, phone) values (:'cid', 'Real Mijoz', '+998907775511') returning id as rc \gset
insert into orders (company_id, customer_id, status, sale_total) values (:'cid', :'rc', 'delivered', 4000000) returning id as ro \gset
insert into payments (company_id, order_id, direction, kind, amount, method) values (:'cid', :'ro', 'in', 'advance', 1000000, 'cash');

-- Xato holat (prod'dagidek): TEST lid va TEST buyurtma real mijozga bog'langan
set session_replication_role = replica;
insert into leads (company_id, full_name, phone, is_test, stage, customer_id)
  values (:'cid', 'TEST lid', '+998907775511', true, 'won', :'rc') returning id as tl \gset
insert into orders (company_id, customer_id, lead_id, status, sale_total, is_test)
  values (:'cid', :'rc', :'tl', 'in_production', 7000000, true) returning id as tor \gset
set session_replication_role = origin;

select count(*) as cust_before from customers where company_id = :'cid' \gset
select count(*) as ord_before from orders where company_id = :'cid' \gset
\i scripts/db/fixes/test_links_preview.sql
select _assert((select count(*) from orders o join customers c on c.id = o.customer_id where o.company_id = :'cid' and o.is_test and not c.is_test) = 1, 'oldin: 1 ta TEST buyurtma real mijozda');

\i scripts/db/fixes/test_links_apply.sql

select _assert((select customer_id from orders where id = :'tor') <> :'rc'::uuid, 'TEST buyurtma real mijozdan ajratildi');
select _assert((select c.is_test from orders o join customers c on c.id = o.customer_id where o.id = :'tor'), 'TEST buyurtma endi TEST mijozda');
select _assert((select c.is_test from leads l join customers c on c.id = l.customer_id where l.id = :'tl'), 'TEST lid endi TEST mijozda');
select _assert((select customer_id from orders where id = :'ro') = :'rc'::uuid, 'REAL buyurtma o''zgarmadi');
select _assert((select full_name || phone from customers where id = :'rc') = 'Real Mijoz+998907775511', 'REAL mijoz o''zgarmadi');
select _assert((select count(*) from orders where company_id = :'cid') = :ord_before, 'hech bir buyurtma o''chirilmadi');
select _assert((select count(*) from customers where company_id = :'cid') = :cust_before + 1, 'faqat 1 ta TEST karta qo''shildi, hech kim o''chirilmadi');
select _assert(not exists (select 1 from customers where company_id = :'cid' and is_test and phone like '%9077755%'), 'real telefon TEST kartaga nusxalanmadi');
select _assert((select count(*) from activity_log where company_id = :'cid' and action = 'test_link_fix') = 3, 'audit: karta + lid + buyurtma yozildi');
select _assert((select sum(customer_debt) from debtors where company_id = :'cid') = 3000000, 'debitorlar: faqat REAL qarz');

-- Idempotent: qayta ishga tushirish hech narsa o'zgartirmaydi
select _assert(pg_temp.fix_test_links() = '{"orders_moved":0,"leads_moved":0}'::jsonb, 'qayta ishga tushirish: 0 o''zgarish');
select _assert((select count(*) from customers where company_id = :'cid') = :cust_before + 1, 'qayta ishga tushirish: yangi karta yaratilmadi');

-- Real lidga bog'langan TEST buyurtma: avtomatik tegilmaydi, butun tranzaksiya bekor qilinadi
insert into leads (company_id, full_name, phone, stage, customer_id) values (:'cid', 'Real lid', '+998907775511', 'won', :'rc') returning id as rl \gset
insert into orders (company_id, customer_id, status, sale_total, is_test)
  values (:'cid', :'rc', 'in_production', 100, true) returning id as tor2 \gset
set session_replication_role = replica;
update orders set lead_id = :'rl' where id = :'tor2';
insert into leads (company_id, full_name, phone, is_test, stage, customer_id)
  values (:'cid', 'TEST lid 2', '+998907775599', true, 'won', :'rc') returning id as tl2 \gset
set session_replication_role = origin;
do $$
declare blocked boolean := false;
begin
  begin
    perform pg_temp.fix_test_links();
  exception when others then
    blocked := sqlerrm like 'Bekor qilindi:%real lidga%';
  end;
  perform _assert(blocked, 'real lidli TEST buyurtma: tuzatish bekor qilindi');
end $$;
select _assert((select customer_id from leads where id = :'tl2') = :'rc'::uuid, 'bekor qilinganda boshqa o''zgarishlar ham qaytdi (atomar)');
select _assert((select count(*) from activity_log where company_id = :'cid' and action = 'test_link_fix') = 3, 'bekor qilinganda audit ham yozilmadi');
set session_replication_role = replica;
update orders set lead_id = null where id = :'tor2';  -- test tozalash (qo'lda ko'rib chiqish simulyatsiyasi)
set session_replication_role = origin;

-- Orqaga qaytarish: 0042 himoyasi TEST↔real qayta bog'lashni bloklaydi
do $$
declare blocked boolean := false;
begin
  begin
    update leads l set customer_id = (a.diff->'customer_id'->>'old')::uuid
    from activity_log a where a.action = 'test_link_fix' and a.entity = 'leads' and a.entity_id = l.id;
  exception when others then blocked := true;
  end;
  perform _assert(blocked, 'rollback: 0042 trigger TEST lidni real mijozga qaytarishni bloklaydi');
end $$;
-- 0042'siz baza (prod hozirgi holati) simulyatsiyasi: down skripti ishlaydi
set session_replication_role = replica;
\i scripts/db/fixes/test_links_down.sql
set session_replication_role = origin;
select _assert((select customer_id from orders where id = :'tor') = :'rc'::uuid, 'down: buyurtma eski holatga qaytdi');
select _assert((select customer_id from leads where id = :'tl') = :'rc'::uuid, 'down: lid eski holatga qaytdi');
