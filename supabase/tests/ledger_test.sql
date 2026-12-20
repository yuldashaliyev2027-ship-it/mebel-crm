-- 0023 sinovi: hisoblar, xarajat kategoriyalari, o'tkazma, Cash Flow, P&L, budjet, kreditor.
\set ON_ERROR_STOP 1

select as_user('00000000-0000-0000-0000-000000000001');
select create_company('Ledger Test', 'L Egasi', '+998901118888') as cid \gset

-- 1) Yangi kompaniyaga standart hisob va kategoriyalar
select case when (select count(*) from money_accounts where company_id = :'cid') = 3
             and (select count(*) from expense_categories where company_id = :'cid') >= 9
            then 'OK: standart hisoblar (3) va kategoriyalar yaratildi' else 'XATO: seed' end;
select id as cash from money_accounts where company_id = :'cid' and kind = 'cash' \gset
select id as bank from money_accounts where company_id = :'cid' and kind = 'bank' \gset
select id as card from money_accounts where company_id = :'cid' and kind = 'card' \gset
select id as reklama from expense_categories where company_id = :'cid' and name = 'Reklama' \gset
update money_accounts set opening_balance = 1000000 where id = :'cash';

-- 2) Buyurtma: 10 mln, tannarx 6 mln, yetkazish 200 ming
insert into factories (company_id, name) values (:'cid', 'L Zavod') returning id as fid \gset
insert into customers (company_id, full_name, phone) values (:'cid', 'L Mijoz', '+998935558888') returning id as cust \gset
insert into orders (company_id, customer_id, factory_id) values (:'cid', :'cust', :'fid') returning id as o1 \gset
insert into order_items (company_id, order_id, title, qty, sale_price) values (:'cid', :'o1', 'Ugalok', 1, 10000000) returning id as i1 \gset
insert into order_item_costs (order_item_id, company_id, cost_price) values (:'i1', :'cid', 6000000);
update orders set status = 'confirmed' where id = :'o1';

-- 3) To'lov hisobi usul bo'yicha avtomatik
insert into payments (company_id, order_id, direction, kind, amount, method) values (:'cid', :'o1', 'in', 'advance', 2000000, 'cash') returning account_id as a1 \gset
insert into payments (company_id, order_id, direction, kind, amount, method) values (:'cid', :'o1', 'in', 'balance', 3000000, 'transfer') returning account_id as a2 \gset
select case when :'a1' = :'cash' and :'a2' = :'bank' then 'OK: naqd → kassa, o''tkazma → bank' else 'XATO: hisob tanlanmadi' end;

update orders set status = 'sent_to_factory' where id = :'o1';
update orders set status = 'in_production' where id = :'o1';

-- 4) Kreditor: ishlab chiqarishda — kelgusi majburiyat
select case when payable_now = 0 and upcoming = 6000000 then 'OK: kreditor — kelgusi 6 mln' else 'XATO: ' || payable_now || '/' || upcoming end
from factory_payables(:'cid');
update orders set status = 'ready' where id = :'o1';
select case when payable_now = 6000000 and upcoming = 0 then 'OK: tayyor — zavodga qarz 6 mln' else 'XATO: ' || payable_now || '/' || upcoming end
from factory_payables(:'cid');
insert into payments (company_id, order_id, direction, kind, amount, method, account_id)
values (:'cid', :'o1', 'out', 'factory', 4000000, 'transfer', :'bank');
select case when payable_now = 2000000 and paid = 4000000 then 'OK: 4 mln to''landi, qarz 2 mln' else 'XATO: ' || payable_now end
from factory_payables(:'cid');

-- 5) Xarajatlar: kategoriyasiz → "Boshqa", kategoriya bilan → "Reklama"; kirimga kategoriya yozilmaydi
insert into payments (company_id, direction, kind, amount, method, note) values (:'cid', 'out', 'other', 300000, 'cash', 'Ofis choy') returning category_id as c1 \gset
insert into payments (company_id, direction, kind, amount, method, note, category_id) values (:'cid', 'out', 'other', 700000, 'card', 'Target', :'reklama');
select case when (select name from expense_categories where id = :'c1') = 'Boshqa' then 'OK: kategoriyasiz xarajat → Boshqa' else 'XATO' end;
insert into payments (company_id, order_id, direction, kind, amount, method, category_id)
values (:'cid', :'o1', 'in', 'balance', 1000000, 'card', :'reklama') returning id as pin \gset
select case when category_id is null then 'OK: kirimga kategoriya yozilmadi' else 'XATO: kirimda kategoriya' end from payments where id = :'pin';

-- 6) Boshqa kompaniyaning hisobi rad etiladi
do $$ begin
  insert into payments (company_id, direction, kind, amount, method, note, account_id)
  select (select id from companies where name = 'Ledger Test'), 'out', 'other', 1000, 'cash', 'x',
         (select id from money_accounts where company_id <> (select id from companies where name = 'Ledger Test') limit 1);
  raise notice 'XATO: begona hisob qabul qilindi';
exception when others then raise notice 'OK: begona hisob — %', sqlerrm; end $$;

-- 7) O'tkazma: kassadan bankka 1 mln
insert into account_transfers (company_id, from_account, to_account, amount, note) values (:'cid', :'cash', :'bank', 1000000, 'Inkassatsiya')
returning id as tr \gset
-- kassa: 1 000 000 + 2 000 000 − 300 000 − 1 000 000 = 1 700 000
-- bank:  3 000 000 − 4 000 000 + 1 000 000 = 0
-- karta: 1 000 000 − 700 000 = 300 000
select string_agg(name || '=' || balance, ', ' order by name) as qoldiqlar from account_balances(:'cid');
select case when (select balance from account_balances(:'cid') where account_id = :'cash') = 1700000
             and (select balance from account_balances(:'cid') where account_id = :'bank') = 0
             and (select balance from account_balances(:'cid') where account_id = :'card') = 300000
            then 'OK: hisob qoldiqlari to''g''ri' else 'XATO: qoldiqlar' end;
select void_transfer(:'tr', 'Xato kiritildi');
select case when (select balance from account_balances(:'cid') where account_id = :'cash') = 2700000
            then 'OK: o''tkazma bekor qilindi — kassa 2.7 mln' else 'XATO: bekor qilish' end;
do $$ begin
  delete from account_transfers;
  if found then raise notice 'XATO: o''tkazma o''chirildi'; else raise notice 'OK: o''tkazmani o''chirib bo''lmaydi'; end if;
end $$;

-- 8) Cash Flow: kirim 6 mln, chiqim zavod 4 mln + xarajat 1 mln = net +1 mln; boshlang'ich 1 mln
select cash_flow(:'cid', (now() at time zone 'Asia/Tashkent')::date - 1, (now() at time zone 'Asia/Tashkent')::date) as cf \gset
select case when (:'cf'::jsonb ->> 'opening')::bigint = 1000000 and (:'cf'::jsonb ->> 'net')::bigint = 1000000
             and (:'cf'::jsonb ->> 'closing')::bigint = 2000000
            then 'OK: Cash Flow 1 mln → +1 mln → 2 mln' else 'XATO: cash flow ' || :'cf' end;

-- 9) P&L: topshirilmagan — daromad yo'q; topshirilgach: 10 − 6 − 0.2 = 3.8 mln yalpi, −1 mln xarajat = 2.8 mln sof
select case when (profit_loss(:'cid', current_date - 1, current_date + 1) ->> 'revenue')::bigint = 0
            then 'OK: topshirilmagan buyurtma daromadga kirmadi' else 'XATO: erta tan olindi' end;
insert into deliveries (company_id, order_id, scheduled_at, cost) values (:'cid', :'o1', now(), 200000);
update orders set status = 'delivered' where id = :'o1';
select profit_loss(:'cid', (now() at time zone 'Asia/Tashkent')::date, (now() at time zone 'Asia/Tashkent')::date) as pl \gset
select case when (:'pl'::jsonb ->> 'revenue')::bigint = 10000000 and (:'pl'::jsonb ->> 'gross_profit')::bigint = 3800000
             and (:'pl'::jsonb ->> 'opex')::bigint = 1000000 and (:'pl'::jsonb ->> 'net_profit')::bigint = 2800000
            then 'OK: P&L yalpi 3.8 mln, sof 2.8 mln' else 'XATO: P&L ' || :'pl' end;

-- 10) Tannarxsiz buyurtma — foyda ko'rsatilmaydi
insert into orders (company_id, customer_id, factory_id) values (:'cid', :'cust', :'fid') returning id as o2 \gset
insert into order_items (company_id, order_id, title, qty, sale_price) values (:'cid', :'o2', 'Stol', 1, 2000000);
update orders set status = 'confirmed' where id = :'o2';
update orders set status = 'sent_to_factory' where id = :'o2';
update orders set status = 'in_production' where id = :'o2';
update orders set status = 'ready' where id = :'o2';
update orders set status = 'delivered' where id = :'o2';
select profit_loss(:'cid', current_date - 1, current_date + 1) as pl2 \gset
select case when :'pl2'::jsonb -> 'gross_profit' = 'null'::jsonb and (:'pl2'::jsonb ->> 'missing_cost')::int = 1
             and :'pl2'::jsonb -> 'net_profit' = 'null'::jsonb
            then 'OK: tannarx yo''q — foyda ko''rsatilmadi' else 'XATO: ' || :'pl2' end;

-- 11) Budjet
insert into budgets (company_id, month, category_id, amount)
values (:'cid', date_trunc('month', (now() at time zone 'Asia/Tashkent'))::date, :'reklama', 500000);
select case when budget = 500000 and actual = 700000 and remaining = -200000
            then 'OK: budjet — reklama 200 ming oshib ketdi' else 'XATO: budjet ' || coalesce(budget, -1) || '/' || actual end
from budget_vs_actual(:'cid', (now() at time zone 'Asia/Tashkent')::date) where category = 'Reklama';
do $$ begin
  insert into budgets (company_id, month, category_id, amount)
  select company_id, '2026-12-15', id, 1 from expense_categories where name = 'Ijara' and company_id = (select id from companies where name = 'Ledger Test');
  raise notice 'XATO: oy boshi bo''lmagan sana';
exception when check_violation then raise notice 'OK: budjet oy boshiga yoziladi'; end $$;

-- 12) Jurnal
select case when exists (select 1 from activity_log where entity = 'account_transfers' and action = 'update')
            then 'OK: o''tkazmani bekor qilish jurnalda' else 'XATO: jurnal' end;
reset role;

-- 13) Sotuvchi (costs.view yo'q) moliyaviy hisobotni ko'rolmaydi
select as_user('00000000-0000-0000-0000-000000000002');
do $$ begin
  perform profit_loss((select company_id from members where user_id = '00000000-0000-0000-0000-000000000002' limit 1), current_date, current_date);
  raise notice 'XATO: sotuvchi P&L ko''rdi';
exception when insufficient_privilege then raise notice 'OK: sotuvchi P&L ko''rolmaydi'; end $$;
do $$ begin
  perform * from account_balances((select company_id from members where user_id = '00000000-0000-0000-0000-000000000002' limit 1));
  raise notice 'XATO: sotuvchi qoldiqni ko''rdi';
exception when insufficient_privilege then raise notice 'OK: sotuvchi hisob qoldig''ini ko''rolmaydi'; end $$;
reset role;
