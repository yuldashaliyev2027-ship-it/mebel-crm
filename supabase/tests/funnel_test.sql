-- 0021 sinovi: 9 bosqichli voronka, javob tezligi, buyurtma hayot sikli.
-- Boshqa testlardan keyin ishlaydi (auth stub, as_user).
\set ON_ERROR_STOP 1

select as_user('00000000-0000-0000-0000-000000000001');
select create_company('Voronka Test', 'V Egasi', '+998901118888') as cid \gset
select id as owner_mid from members where company_id = :'cid' and role = 'owner' \gset
insert into factories (company_id, name) values (:'cid', 'V Zavod') returning id as fid \gset

-- 1) Yangi bosqichlar va javob tezligi
insert into leads (company_id, full_name, phone, source, assigned_to)
values (:'cid', 'Nodira', '+998905550011', 'instagram', :'owner_mid') returning id as l1 \gset
select case when first_response_at is null then 'OK: javob hali yo''q' else 'XATO: javob vaqti oldindan qo''yildi' end from leads where id = :'l1';
update leads set stage = 'awaiting_contact' where id = :'l1';
select case when first_response_at is null then 'OK: "kutilmoqda" javob hisoblanmaydi' else 'XATO: kutish javob deb olindi' end from leads where id = :'l1';
insert into lead_events (company_id, lead_id, kind, body, author_id) values (:'cid', :'l1', 'call', 'Gaplashdik', :'owner_mid');
select case when first_response_at is not null then 'OK: birinchi qo''ng''iroq — javob vaqti yozildi' else 'XATO: javob vaqti yo''q' end from leads where id = :'l1';
update leads set stage = 'qualified' where id = :'l1';
update leads set stage = 'negotiation' where id = :'l1';
select case when lead_open(stage) then 'OK: muzokara — ochiq bosqich' else 'XATO' end from leads where id = :'l1';

-- 2) Buyurtma ochilsa lid "Buyurtmaga aylandi"
select save_order(jsonb_build_object(
  'company_id', :'cid', 'lead_id', :'l1', 'factory_id', :'fid', 'deadline', (current_date + 20)::text,
  'items', jsonb_build_array(jsonb_build_object('title', 'Ugalok', 'qty', 1, 'sale_price', 8000000)))) as oid \gset
select case when stage = 'converted' and customer_id is not null then 'OK: lid buyurtmaga aylandi, mijoz bog''landi'
            else 'XATO: lid ' || stage end from leads where id = :'l1';
select case when exists (select 1 from lead_events where lead_id = :'l1' and kind = 'stage' and to_stage = 'converted')
            then 'OK: tarixda "Buyurtmaga aylandi" bor' else 'XATO: tarixda yo''q' end;

-- 3) Avans tushdi → "Avans olindi"; tarkib hali o'zgaradi
update orders set status = 'confirmed' where id = :'oid';
insert into payments (company_id, order_id, direction, kind, amount, method) values (:'cid', :'oid', 'in', 'advance', 1500000, 'cash');
select case when status = 'advance_paid' then 'OK: avans kirimi — "Avans olindi"' else 'XATO: ' || status end from orders where id = :'oid';
update order_items set sale_price = 8200000 where order_id = :'oid';
select case when sale_total = 8200000 then 'OK: avansdan keyin ham tarkib o''zgaradi' else 'XATO: ' || sale_total end from orders where id = :'oid';

-- 4) Noto'g'ri o'tish rad etiladi
do $$ begin
  update orders set status = 'installing' where status = 'advance_paid' and company_id = (select id from companies where name = 'Voronka Test');
  raise notice 'XATO: avansdan o''rnatishga sakradi';
exception when others then raise notice 'OK: %', sqlerrm; end $$;

-- 5) Zavod → sifat nazorati → tayyor → yo'lda → o'rnatilmoqda → topshirildi
update orders set status = 'sent_to_factory' where id = :'oid';
select set_production_stage(:'oid', 'cutting');
select set_production_stage(:'oid', 'ready');
select case when status = 'quality_check' then 'OK: zavod tayyor — sifat nazorati' else 'XATO: ' || status end from orders where id = :'oid';
select case when count(*) = 1 then 'OK: sifat nazorati — ishlab chiqarish doskasida' else 'XATO' end from production_board where id = :'oid' and status = 'quality_check';
select set_production_stage(:'oid', 'assembly');
select case when status = 'in_production' then 'OK: nuqson — zavodga qaytdi' else 'XATO: ' || status end from orders where id = :'oid';
select set_production_stage(:'oid', 'ready');
update orders set status = 'ready' where id = :'oid';
insert into deliveries (company_id, order_id, driver_id, scheduled_at) values (:'cid', :'oid', :'owner_mid', now()) returning id as did \gset
select set_delivery_status(:'did', 'on_the_way');
update orders set status = 'installing' where id = :'oid';
select set_delivery_status(:'did', 'delivered', 'O''rnatildi', 'x/delivery/v.jpg', 0);
select case when status = 'delivered' then 'OK: o''rnatishdan keyin topshirildi' else 'XATO: ' || status end from orders where id = :'oid';

-- 6) Mebel Market: yangi holatlar eskiga moslanadi (ichki funksiya — superuser)
reset role;
select case when _zm_status('advance_paid') = 'confirmed' and _zm_status('quality_check') = 'in_production'
             and _zm_status('installing') = 'delivering' and _zm_status('ready') = 'ready'
            then 'OK: Mebel Market holat moslashuvi' else 'XATO: zm' end;

select as_user('00000000-0000-0000-0000-000000000001');
-- 7) Hisobot va dashboard: "Buyurtmaga aylandi" yutuq hisoblanadi
select case when (report_month(:'cid', current_date) -> 'sales_team' -> 0 ->> 'converted')::int = 1
             and (report_month(:'cid', current_date) -> 'funnel' ->> 'converted')::int = 1
            then 'OK: hisobot — sotuvchi samaradorligi va voronka' else 'XATO: ' || (report_month(:'cid', current_date) ->> 'sales_team') end;
select case when (dashboard_data(:'cid') -> 'kpi' ->> 'won')::int = 1 then 'OK: dashboard — konversiya converted bilan'
            else 'XATO: ' || (dashboard_data(:'cid') -> 'kpi' ->> 'won') end;
reset role;
