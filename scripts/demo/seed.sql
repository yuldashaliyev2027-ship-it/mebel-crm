-- IBRAT BUSINESS OS — DEMO / TEST seed. FAQAT SINTETIK MA'LUMOT.
-- Faqat lokal yoki alohida demo bazaga: setup-local.sh production URL'ni rad etadi.
-- Kutilgan natija (joriy oy, real): kirim 1 000 000, qaytarish 200 000, chiqim 100 000 → sof 700 000.
-- TEST zanjiri: TEST lid → TEST mijoz → TEST buyurtma → 400 000 avans (+ 50 000 000 TEST avans) — real hisobotga kirmaydi.
\set ON_ERROR_STOP 1
\if :{?owner}
\else
  \echo 'owner (auth user id) kerak: psql -v owner=<uuid>'
  \quit 1
\endif
\if :{?loader}
\else
  \set loader ''
\endif

do $$ begin
  if exists (select 1 from companies where name = 'Ibrat Mebel (DEMO)') then
    raise exception 'DEMO seed allaqachon qo''llangan';
  end if;
end $$;

select set_config('request.jwt.claim.sub', :'owner', false);
set role authenticated;
select create_company('Ibrat Mebel (DEMO)', 'Boss (demo)', '+998900000001') as cid \gset
reset role;
select set_config('request.jwt.claim.sub', '', false);

update companies set monthly_target = 60000000, address = 'Toshkent (demo)' where id = :'cid';

-- Katalog: tasdiqlangan narxlar (CEO QC faqat shularni "tasdiqlangan narx" deb qabul qiladi)
insert into products (company_id, name, category, base_price, material, warranty_months) values
  (:'cid', 'Divan "Milano" 3 o''rinli', 'Divan', 6500000, 'Velyur, qayin karkas', 18),
  (:'cid', 'Burchak divan "Roma"', 'Divan', 8900000, 'Rogojka, qayin karkas', 18),
  (:'cid', 'Divan-kravat "Nova"', 'Divan', 4800000, 'Velyur', 12),
  (:'cid', 'Oshxona to''plami "Oila"', 'Oshxona', 14000000, 'LDSP Egger', 24),
  (:'cid', 'Yotoqxona "Sharq"', 'Yotoqxona', 12500000, 'MDF', 24);

-- Real lidlar (12 ta, joriy oy) — telefonlar sintetik (+99890000xxxx)
insert into leads (company_id, full_name, phone, source, stage, interest, budget, created_at)
select :'cid', 'Mijoz ' || g, '+9989000010' || lpad(g::text, 2, '0'),
       (array['instagram','telegram','phone','referral','facebook','tiktok'])[1 + g % 6]::lead_source,
       'new', (array['Divan','Burchak divan','Oshxona','Yotoqxona'])[1 + g % 4], 5000000 + g * 250000,
       date_trunc('month', now() at time zone 'Asia/Tashkent') at time zone 'Asia/Tashkent' + make_interval(hours => g * 5)
from generate_series(1, 12) g;

-- Real buyurtma va to'lovlar (P0-01 stsenariysi)
insert into customers (company_id, full_name, phone) values (:'cid', 'Mijoz 1', '+998900001001') on conflict do nothing;
select id as real_cust from customers where company_id = :'cid' and phone_key like '%900001001' limit 1 \gset
insert into orders (company_id, customer_id, status, deadline, delivery_address)
values (:'cid', :'real_cust', 'confirmed', (now() + interval '20 days')::date, 'Toshkent, demo ko''cha 1')
returning id as real_order \gset
insert into order_items (company_id, order_id, title, qty, sale_price)
values (:'cid', :'real_order', 'Divan "Milano" 3 o''rinli', 1, 6500000);
insert into payments (company_id, order_id, direction, kind, amount, method, note) values
  (:'cid', :'real_order', 'in', 'advance', 1000000, 'cash', 'DEMO: avans'),
  (:'cid', :'real_order', 'in', 'refund', 200000, 'cash', 'DEMO: qaytarish'),
  (:'cid', null, 'out', 'other', 100000, 'cash', 'DEMO: xo''jalik xarajati');

-- TEST zanjiri (P0-02): TEST lid → win_lead → TEST mijoz → TEST buyurtma → 400 000 avans
insert into leads (company_id, full_name, phone, source, stage, interest, is_test)
values (:'cid', 'Sintetik TEST lid', '+998900009999', 'instagram', 'new', 'Divan', true)
returning id as test_lead \gset
select set_config('request.jwt.claim.sub', :'owner', false);
set role authenticated;
select win_lead(:'test_lead') as test_cust \gset
reset role;
select set_config('request.jwt.claim.sub', '', false);
insert into orders (company_id, customer_id, lead_id, status) values (:'cid', :'test_cust', :'test_lead', 'confirmed')
returning id as test_order \gset
insert into order_items (company_id, order_id, title, qty, sale_price)
values (:'cid', :'test_order', 'Burchak divan "Roma" (TEST)', 7, 8900000);
-- front "real" yuborsa ham server TEST qiladi (trigger)
insert into payments (company_id, order_id, direction, kind, amount, method, is_test, note) values
  (:'cid', :'test_order', 'in', 'advance', 400000, 'card', false, 'DEMO TEST: avans'),
  (:'cid', :'test_order', 'in', 'advance', 50000000, 'card', false, 'DEMO TEST: katta avans');

-- 502 ta to'lov (P0-03): alohida "yuk sinovi" kompaniyasi, jami 510 000
\if :{?loader}
\if :'loader' != ''
select set_config('request.jwt.claim.sub', :'loader', false);
set role authenticated;
select create_company('Yuk sinovi (DEMO)', 'Kassir (demo)', '+998900000002') as lid \gset
reset role;
select set_config('request.jwt.claim.sub', '', false);
insert into payments (company_id, direction, kind, amount, method, note, paid_at)
select :'lid', 'in', 'other', case when g = 502 then 9000 else 1000 end, 'cash', 'DEMO yuk ' || g,
       now() - make_interval(secs => g)
from generate_series(1, 502) g;
\endif
\endif

select 'cid' k, :'cid'::text v
union all select 'real_net', (cash_totals(:'cid', date_trunc('month', (now() at time zone 'Asia/Tashkent'))::date, (now() at time zone 'Asia/Tashkent')::date) ->> 'net')
union all select 'test_received', (cash_totals(:'cid', date_trunc('month', (now() at time zone 'Asia/Tashkent'))::date, (now() at time zone 'Asia/Tashkent')::date, true) ->> 'received');
