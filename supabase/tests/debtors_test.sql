-- 0044: debitorlar ko'rinishi va bosh panel qarzdorlar soni faqat REAL buyurtmalar.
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
grant execute on function _assert(boolean, text) to authenticated;

insert into auth.users values ('00000000-0000-0000-0000-0000000004d1') on conflict do nothing;
select as_user('00000000-0000-0000-0000-0000000004d1');
select create_company('Debitor Mebel', 'Deb Boss', '+998900004d01') as cid \gset
reset role;

insert into customers (company_id, full_name, phone) values (:'cid', 'Real D', '+998907770d11') returning id as rc \gset
insert into customers (company_id, full_name, phone, is_test) values (:'cid', 'TEST D', '+998907770d12', true) returning id as tc \gset
insert into orders (company_id, customer_id, status, sale_total) values (:'cid', :'rc', 'delivered', 3000000) returning id as ro \gset
insert into orders (company_id, customer_id, status, sale_total) values (:'cid', :'tc', 'delivered', 9000000) returning id as tor \gset
insert into payments (company_id, order_id, direction, kind, amount, method) values
  (:'cid', :'ro', 'in', 'advance', 1000000, 'cash'),
  (:'cid', :'tor', 'in', 'advance', 500000, 'cash');

select as_user('00000000-0000-0000-0000-0000000004d1');
select _assert((select count(*) from debtors where company_id = :'cid') = 1, 'debtors: faqat 1 ta REAL buyurtma');
select _assert((select sum(customer_debt) from debtors where company_id = :'cid') = 2000000, 'debtors: REAL qarz 2 000 000 (TEST 8 500 000 kirmaydi)');
select _assert(not exists (select 1 from debtors where order_id = :'tor'), 'debtors: TEST buyurtma yo''q');
select _assert(((dashboard_data(:'cid')) -> 'alerts' ->> 'debtors')::int = 1
            or ((dashboard_data(:'cid')) #>> '{debtors}')::int = 1
            or (select count(*) from jsonb_path_query(dashboard_data(:'cid')::jsonb, 'strict $.**.debtors') v where v::text = '1') > 0,
  'dashboard: qarzdorlar soni 1 (TEST sanalmaydi)');
reset role;
