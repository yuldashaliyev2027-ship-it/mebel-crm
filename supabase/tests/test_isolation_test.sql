-- QA audit P0-01, P0-02, P0-03 regression sinovlari (0042).
-- Har bir tekshiruv _assert orqali: noto'g'ri bo'lsa EXCEPTION (runner FAIL qaytaradi).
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

insert into auth.users values ('00000000-0000-0000-0000-0000000004a1') on conflict do nothing;
select as_user('00000000-0000-0000-0000-0000000004a1');
select create_company('Izolyatsiya Mebel', 'Iso Boss', '+998900004401') as cid \gset
reset role;

-- Tayyorlov (superuser — server action o'rnida)
insert into customers (company_id, full_name, phone) values (:'cid', 'Real Mijoz', '+998907770011') returning id as real_cust \gset
insert into orders (company_id, customer_id, status, sale_total) values (:'cid', :'real_cust', 'confirmed', 5000000) returning id as real_order \gset
select :'real_order'::uuid is not null as order_ok;

-- ====================================================================
-- P0-01: kirim 1 000 000, qaytarish 200 000, chiqim 100 000 → sof 700 000
-- ====================================================================
insert into payments (company_id, order_id, direction, kind, amount, method) values
  (:'cid', :'real_order', 'in', 'advance', 1000000, 'cash'),
  (:'cid', :'real_order', 'in', 'refund', 200000, 'cash'),
  (:'cid', null, 'out', 'other', 100000, 'cash');

create temp table snap (k text primary key, v numeric);
grant all on snap to authenticated;

select as_user('00000000-0000-0000-0000-0000000004a1');
select today_tk, (date_trunc('month', today_tk))::date as m0 from (select (now() at time zone 'Asia/Tashkent')::date today_tk) t \gset
insert into snap values
  ('cash_totals', (cash_totals(:'cid', :'m0', :'today_tk') ->> 'net')::numeric),
  ('report_month', ((report_month(:'cid', :'m0') -> 'cash' ->> 'in')::numeric - (report_month(:'cid', :'m0') -> 'cash' ->> 'out')::numeric)),
  ('dashboard', ((dashboard_data(:'cid') -> 'kpi' ->> 'revenue')::numeric - (dashboard_data(:'cid') -> 'kpi' ->> 'expenses')::numeric)),
  ('agency', ((crm_period_metrics(:'cid', :'m0', :'today_tk') -> 'cash' ->> 'net')::numeric));
select _assert(v = 700000, 'P0-01 ' || k || ' = 700 000 (TEST avansidan oldin): ' || v) from snap order by k;
reset role;

-- TEST mijoz + TEST buyurtma + 50 000 000 avans
insert into customers (company_id, full_name, phone, is_test) values (:'cid', 'Sintetik', '+998900000050', true) returning id as test_cust \gset
insert into orders (company_id, customer_id, status, sale_total) values (:'cid', :'test_cust', 'confirmed', 90000000) returning id as test_order \gset
select _assert(is_test, 'P0-02 TEST mijozning buyurtmasi avtomatik TEST') from orders where id = :'test_order';
-- front "real" deb yuborsa ham server TEST qiladi
insert into payments (company_id, order_id, direction, kind, amount, method, is_test) values (:'cid', :'test_order', 'in', 'advance', 50000000, 'card', false);
select _assert(is_test, 'P0-01 TEST buyurtma to''lovi server tomonidan TEST (front qiymati e''tiborsiz)') from payments where order_id = :'test_order';

select as_user('00000000-0000-0000-0000-0000000004a1');
select _assert((cash_totals(:'cid', :'m0', :'today_tk') ->> 'net')::numeric = 700000, 'P0-01 cash_totals TEST avansidan keyin ham 700 000');
select _assert(((report_month(:'cid', :'m0') -> 'cash' ->> 'in')::numeric - (report_month(:'cid', :'m0') -> 'cash' ->> 'out')::numeric) = 700000,
               'P0-01 CRM oylik hisobot TEST avansidan keyin ham 700 000');
select _assert(((dashboard_data(:'cid') -> 'kpi' ->> 'revenue')::numeric - (dashboard_data(:'cid') -> 'kpi' ->> 'expenses')::numeric) = 700000,
               'P0-01 Dashboard TEST avansidan keyin ham 700 000');
select _assert((crm_period_metrics(:'cid', :'m0', :'today_tk') -> 'cash' ->> 'net')::numeric = 700000, 'P0-01 AI Agency (crm_period_metrics) 700 000');
select _assert((cash_totals(:'cid', :'m0', :'today_tk', true) ->> 'received')::numeric = 50000000, 'P0-01 TEST hisobotida 50 000 000 ko''rinadi');
-- Moliya moduli (faza-3) bo'lsa — cash_flow ham
do $$
declare c uuid := (select id from companies where name = 'Izolyatsiya Mebel'); m0 date; t date; cf jsonb;
begin
  if to_regprocedure('public.cash_flow(uuid,date,date)') is null then
    raise notice 'OK: P0-01 moliya cash_flow — modul yo''q (faza-3 birlashtirilganda tekshiriladi)';
    return;
  end if;
  t := (now() at time zone 'Asia/Tashkent')::date; m0 := date_trunc('month', t)::date;
  cf := cash_flow(c, m0, t);
  perform _assert((cf ->> 'net')::numeric = 700000, 'P0-01 Moliya cash_flow 700 000: ' || (cf ->> 'net'));
  perform _assert((profit_loss(c, m0, t) ->> 'opex')::numeric = 100000, 'P0-01 Moliya P&L opex 100 000 (TEST xarajatsiz)');
end $$;
reset role;

-- TEST xarajat (buyurtmasiz) — real KPI o'zgarmaydi (P1-04 bilan bog'liq)
insert into payments (company_id, order_id, direction, kind, amount, method, is_test) values (:'cid', null, 'out', 'other', 999000000, 'cash', true);
select as_user('00000000-0000-0000-0000-0000000004a1');
select _assert((cash_totals(:'cid', :'m0', :'today_tk') ->> 'out')::numeric = 100000, 'P1-04 katta TEST xarajat real chiqimga qo''shilmadi');
select _assert((cash_totals(:'cid', :'m0', :'today_tk', true) ->> 'out')::numeric = 999000000, 'P1-04 TEST xarajat TEST hisobotida ko''rinadi');
reset role;

-- TEST belgisini qo'lda o'zgartirib bo'lmaydi
do $$ begin
  update payments set is_test = false where amount = 50000000;
  raise exception 'XATO: TEST belgisi o''zgartirildi';
exception when others then
  if sqlerrm like 'XATO:%' then raise; end if;
  raise notice 'OK: P0-01 to''lov TEST belgisi o''zgarmas (%)', sqlerrm;
end $$;

-- ====================================================================
-- P0-02: TEST lid → mijoz → buyurtma → 400 000 avans
-- ====================================================================
-- (a) TEST lid real mijozning telefoni bilan (eng xavfli holat)
insert into leads (company_id, full_name, phone, is_test) values (:'cid', 'Sintetik lid', '+998907770011', true) returning id as clash_lead \gset
select _assert(customer_id is null, 'P0-02 TEST lid real raqam bo''yicha real mijozga avtomatik ulanmadi') from leads where id = :'clash_lead';
select as_user('00000000-0000-0000-0000-0000000004a1');
do $$ begin
  perform win_lead((select id from leads where full_name = 'Sintetik lid'));
  raise exception 'XATO: TEST lid real mijoz raqami bilan konvertatsiya bo''ldi';
exception when others then
  if sqlerrm like 'XATO:%' then raise; end if;
  raise notice 'OK: P0-02 TEST lid (real raqam) konvertatsiyasi bloklandi: %', sqlerrm;
end $$;
reset role;
select _assert(count(*) = 1, 'P0-02 real mijoz yozuvi o''zgarmadi')
from customers where id = :'real_cust' and not is_test and full_name = 'Real Mijoz' and merged_into is null;
select _assert(count(*) = 1, 'P0-02 shu raqamli yangi mijoz yaratilmadi')
from customers where company_id = :'cid' and phone_key = '907770011';

-- (b) TEST lid o'z (sintetik) raqami bilan → TEST mijoz → TEST buyurtma → 400 000 TEST avans
insert into leads (company_id, full_name, phone, is_test) values (:'cid', 'Sintetik lid 2', '+998900000400', true) returning id as test_lead \gset
select as_user('00000000-0000-0000-0000-0000000004a1');
select win_lead(:'test_lead') as test_lead_cust \gset
reset role;
select _assert(:'test_lead_cust'::uuid <> :'real_cust'::uuid, 'P0-02 TEST lid real mijozga bog''lanmadi');
select _assert(is_test, 'P0-02 TEST liddan yaratilgan mijoz TEST') from customers where id = :'test_lead_cust';
insert into orders (company_id, customer_id, lead_id, status, sale_total, is_test)
values (:'cid', :'test_lead_cust', :'test_lead', 'confirmed', 3000000, false) returning id as tl_order \gset
select _assert(is_test, 'P0-02 TEST liddan buyurtma TEST (front false yuborsa ham)') from orders where id = :'tl_order';
insert into payments (company_id, order_id, direction, kind, amount, method) values (:'cid', :'tl_order', 'in', 'advance', 400000, 'cash');
select _assert(is_test, 'P0-02 400 000 avans TEST') from payments where order_id = :'tl_order';
select as_user('00000000-0000-0000-0000-0000000004a1');
select _assert((crm_period_metrics(:'cid', :'m0', :'today_tk') -> 'cash' ->> 'net')::numeric = 700000, 'P0-02 AI Agency real kassa 700 000 da qoldi (1 100 000 emas)');
select _assert(((report_month(:'cid', :'m0') -> 'cash' ->> 'in')::numeric - (report_month(:'cid', :'m0') -> 'cash' ->> 'out')::numeric) = 700000, 'P0-02 CRM oylik hisobot o''zgarmadi');
select _assert((crm_period_metrics(:'cid', :'m0', :'today_tk', true) -> 'cash' ->> 'received')::numeric = 50400000, 'P0-02 TEST kontekstida 400 000 avans ko''rinadi');
reset role;

-- Noto'g'ri bog'lash bloklanadi
do $$ begin
  update leads set customer_id = (select id from customers where full_name = 'Real Mijoz') where full_name = 'Sintetik lid 2';
  raise exception 'XATO: TEST lid real mijozga bog''landi';
exception when others then
  if sqlerrm like 'XATO:%' then raise; end if;
  raise notice 'OK: P0-02 TEST lid → real mijoz bloklandi';
end $$;
do $$ begin
  update orders set customer_id = (select id from customers where full_name = 'Sintetik') where sale_total = 5000000;
  raise exception 'XATO: real buyurtma TEST mijozga ko''chdi';
exception when others then
  if sqlerrm like 'XATO:%' then raise; end if;
  raise notice 'OK: P0-02 real buyurtma → TEST mijoz bloklandi';
end $$;

-- Teskari: REAL lid → real mijoz → real buyurtma → real kassaga qo'shiladi
insert into leads (company_id, full_name, phone) values (:'cid', 'Haqiqiy Xaridor', '+998907779999') returning id as real_lead \gset
select as_user('00000000-0000-0000-0000-0000000004a1');
select win_lead(:'real_lead') as real_lead_cust \gset
reset role;
select _assert(not is_test, 'P0-02 real liddan mijoz real') from customers where id = :'real_lead_cust';
insert into orders (company_id, customer_id, lead_id, status, sale_total) values (:'cid', :'real_lead_cust', :'real_lead', 'confirmed', 2000000) returning id as rl_order \gset
insert into payments (company_id, order_id, direction, kind, amount, method) values (:'cid', :'rl_order', 'in', 'advance', 400000, 'cash');
select _assert(not is_test, 'P0-02 real avans real') from payments where order_id = :'rl_order';
select as_user('00000000-0000-0000-0000-0000000004a1');
select _assert((cash_totals(:'cid', :'m0', :'today_tk') ->> 'net')::numeric = 1100000, 'P0-02 real lid avansi real kassaga qo''shildi (1 100 000)');
reset role;

-- ====================================================================
-- P0-03: qatorlar soni va chegara sanalari (limitsiz SQL aggregate)
-- ====================================================================
insert into auth.users values ('00000000-0000-0000-0000-0000000004b1') on conflict do nothing;
select as_user('00000000-0000-0000-0000-0000000004b1');
select create_company('Kassa Hajm', 'Kassa Boss', '+998900004402') as kid \gset
reset role;

-- Har kun alohida hajm: 2025-03-01..08 → 0,1,499,500,501,502(+2×5000),1001,10000 ta 1 000 so'mlik chiqim
insert into payments (company_id, direction, kind, amount, method, paid_at)
select :'kid', 'out', 'other', 1000, 'cash', (d::text || ' 12:00:00+05')::timestamptz
from (values ('2025-03-02'::date, 1), ('2025-03-03', 499), ('2025-03-04', 500), ('2025-03-05', 501),
             ('2025-03-06', 500), ('2025-03-07', 1001), ('2025-03-08', 10000)) v(d, n), generate_series(1, n);
insert into payments (company_id, direction, kind, amount, method, paid_at) values
  (:'kid', 'out', 'other', 5000, 'cash', '2025-03-06 08:00:00+05'),
  (:'kid', 'out', 'other', 5000, 'cash', '2025-03-06 23:59:59.999999+05');   -- kun oxiri
-- Chegara: oy/yil oxiri va keyingi kun 00:00
insert into payments (company_id, direction, kind, amount, method, paid_at) values
  (:'kid', 'out', 'other', 7, 'cash', '2025-03-31 23:59:59.999999+05'),
  (:'kid', 'out', 'other', 70, 'cash', '2025-04-01 00:00:00+05'),
  (:'kid', 'out', 'other', 300, 'cash', '2025-12-31 23:59:59.999999+05'),
  (:'kid', 'out', 'other', 3000, 'cash', '2026-01-01 00:00:00+05');
-- Dublikat (ikki alohida haqiqiy yozuv — ikkalasi ham hisoblanadi), bekor qilingan, TEST
insert into payments (company_id, direction, kind, amount, method, paid_at) values
  (:'kid', 'out', 'other', 111, 'cash', '2025-03-09 10:00:00+05'),
  (:'kid', 'out', 'other', 111, 'cash', '2025-03-09 10:00:00+05');
insert into payments (company_id, direction, kind, amount, method, paid_at, voided_at) values
  (:'kid', 'out', 'other', 222222, 'cash', '2025-03-09 11:00:00+05', now());
insert into payments (company_id, direction, kind, amount, method, paid_at, is_test) values
  (:'kid', 'out', 'other', 333333, 'cash', '2025-03-09 12:00:00+05', true);

select as_user('00000000-0000-0000-0000-0000000004b1');
select _assert((cash_totals(:'kid', d, d) ->> 'count')::int = n and (cash_totals(:'kid', d, d) ->> 'out')::numeric = s,
               format('P0-03 %s: %s ta to''lov → chiqim %s', d, n, s))
from (values ('2025-03-01'::date, 0, 0), ('2025-03-02', 1, 1000), ('2025-03-03', 499, 499000), ('2025-03-04', 500, 500000),
             ('2025-03-05', 501, 501000), ('2025-03-06', 502, 510000), ('2025-03-07', 1001, 1001000),
             ('2025-03-08', 10000, 10000000)) v(d, n, s);
select _assert((cash_totals(:'kid', '2025-03-09', '2025-03-09') ->> 'out')::numeric = 222,
               'P0-03 dublikat ikkalasi hisoblandi, bekor qilingan va TEST hisoblanmadi');
select _assert((cash_totals(:'kid', '2025-03-31', '2025-03-31') ->> 'out')::numeric = 7, 'P0-03 oy oxiri 23:59:59.999999 kirdi, 00:00 kirmadi');
select _assert((cash_totals(:'kid', '2025-04-01', '2025-04-01') ->> 'out')::numeric = 70, 'P0-03 keyingi oy 00:00:00 keyingi oyda');
select _assert((cash_totals(:'kid', '2025-12-31', '2025-12-31') ->> 'out')::numeric = 300
               and (cash_totals(:'kid', '2026-01-01', '2026-01-01') ->> 'out')::numeric = 3000, 'P0-03 yil oxiri chegarasi');
select _assert(((report_month(:'kid', '2025-03-01') -> 'cash' ->> 'out')::numeric)
               = (cash_totals(:'kid', '2025-03-01', '2025-03-31') ->> 'out')::numeric,
               'P0-03 CRM oylik hisobot = cash_totals (13 000+ qator, limitsiz)');
do $$
declare k uuid := (select id from companies where name = 'Kassa Hajm');
begin
  if to_regprocedure('public.cash_flow(uuid,date,date)') is null then
    raise notice 'OK: P0-03 moliya cash_flow — modul yo''q'; return;
  end if;
  perform _assert(-(cash_flow(k, '2025-03-06', '2025-03-06') ->> 'net')::numeric = 510000, 'P0-03 Moliya cash_flow 502 ta → 510 000');
  perform _assert(-(cash_flow(k, '2025-03-08', '2025-03-08') ->> 'net')::numeric = 10000000, 'P0-03 Moliya cash_flow 10 000 ta');
end $$;
reset role;
