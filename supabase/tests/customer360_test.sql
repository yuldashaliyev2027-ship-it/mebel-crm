-- 0019 sinovi: Customer 360, lid va mijoz dublikatlarini birlashtirish.
-- Boshqa testlardan keyin ishlaydi (auth stub, as_user).
\set ON_ERROR_STOP 1

select as_user('00000000-0000-0000-0000-000000000001');
select create_company('Dublikat Test', 'D Egasi', '+998901119999') as cid \gset
reset role;
insert into members (company_id, user_id, full_name, role, permissions)
values (:'cid', '00000000-0000-0000-0000-000000000002', 'D Sotuvchi', 'sales',
        array['leads.edit','orders.edit']) returning id as sales_mid \gset

select as_user('00000000-0000-0000-0000-000000000001');
select id as owner_mid from members where company_id = :'cid' and role = 'owner' \gset
insert into customers (company_id, full_name, phone) values (:'cid', 'Bilol Egamov', '+998994369904') returning id as cust \gset

-- 1) Bir raqam — bitta faol mijoz
do $$ begin
  insert into customers (company_id, full_name, phone)
  select id, 'Bilol 2', '99 436 99 04' from companies where name = 'Dublikat Test';
  raise notice 'XATO: bir xil raqamli ikkinchi mijoz yaratildi';
exception when unique_violation then raise notice 'OK: bir xil raqamli ikkinchi mijoz rad etildi'; end $$;

-- 2) Yangi lid ma'lum raqam bilan — avtomatik mijozga bog'lanadi
insert into leads (company_id, full_name, phone, source, stage, interest, assigned_to)
values (:'cid', 'Bilol Egamov', '+998994369904', 'instagram', 'offer', 'Ugalok', :'owner_mid') returning id as l1 \gset
insert into leads (company_id, full_name, phone, source, stage, interest, budget, assigned_to)
values (:'cid', 'Bilol', '994369904', 'zayd_market', 'contacted', 'Spalniy', 9000000, :'sales_mid') returning id as l2 \gset
select case when count(*) = 2 then 'OK: ikkala lid mijozga bog''landi' else 'XATO: bog''lanmadi ' || count(*) end
from leads where id in (:'l1', :'l2') and customer_id = :'cust';

-- 3) Dublikatlar ko'rinishi
select case when count(*) = 2 then 'OK: dublikat juftlik topildi (ikki tomondan)' else 'XATO: dublikat ' || count(*) end
from lead_duplicates where company_id = :'cid';
insert into lead_events (company_id, lead_id, kind, body, author_id) values (:'cid', :'l2', 'note', 'Ikkinchi lid izohi', :'owner_mid');
reset role;

-- 4) Sotuvchi boshqaning lidini birlashtira olmaydi
select as_user('00000000-0000-0000-0000-000000000002');
do $$ begin
  perform merge_leads((select id from leads where full_name = 'Bilol' and source = 'zayd_market' and company_id = (select company_id from members where full_name = 'D Sotuvchi')),
                      (select id from leads where full_name = 'Bilol Egamov' and company_id = (select company_id from members where full_name = 'D Sotuvchi')));
  raise notice 'XATO: sotuvchi begona lidni birlashtirdi';
exception when insufficient_privilege or others then raise notice 'OK: sotuvchi begona lidni birlashtira olmadi'; end $$;
reset role;

-- 5) Egasi birlashtiradi: l2 → l1
select as_user('00000000-0000-0000-0000-000000000001');
select merge_leads(:'l1', :'l2') = :'l1'::uuid as merged;
select case when stage = 'offer' and budget = 9000000 and interest = E'Ugalok\nSpalniy'
            then 'OK: asosiy lid to''ldirildi (bosqich offer, byudjet, qiziqish)'
            else 'XATO: ' || stage || ' ' || coalesce(budget::text, '-') || ' ' || coalesce(interest, '-') end
from leads where id = :'l1';
select case when stage = 'lost' and lost_reason = 'Dublikat' and merged_into = :'l1'
            then 'OK: dublikat lid yopildi va bog''landi' else 'XATO: dublikat holati' end
from leads where id = :'l2';
select case when exists (select 1 from lead_events where lead_id = :'l1' and body = 'Ikkinchi lid izohi')
             and exists (select 1 from lead_events where lead_id = :'l1' and kind = 'merge')
            then 'OK: tarix ko''chdi, birlashtirish yozuvi bor' else 'XATO: tarix ko''chmadi' end;
select case when count(*) = 0 then 'OK: dublikat ro''yxati bo''shadi' else 'XATO: dublikat qoldi' end
from lead_duplicates where company_id = :'cid';

-- 6) Yopilgan lidni birlashtirib bo'lmaydi
do $$ begin
  perform merge_leads((select id from leads where full_name = 'Bilol Egamov' and source = 'instagram' and stage = 'offer' limit 1),
                      (select id from leads where full_name = 'Bilol' and source = 'zayd_market' limit 1));
  raise notice 'XATO: yopilgan lid qayta birlashtirildi';
exception when others then raise notice 'OK: %', sqlerrm; end $$;

-- 7) Mijozlarni birlashtirish: boshqa raqamli "ikkinchi karta"
insert into customers (company_id, full_name, phone, address) values (:'cid', 'B. Egamov', '+998901234500', 'Toshkent, Chilonzor 5') returning id as cust2 \gset
insert into leads (company_id, full_name, phone, source, assigned_to) values (:'cid', 'B. Egamov', '+998901234500', 'telegram', :'owner_mid') returning id as l3 \gset
select merge_customers(:'cust', :'cust2') = :'cust'::uuid as cust_merged;
select case when (select customer_id from leads where id = :'l3') = :'cust'
             and (select address from customers where id = :'cust') = 'Toshkent, Chilonzor 5'
             and (select merged_into from customers where id = :'cust2') = :'cust'
            then 'OK: lid ko''chdi, manzil to''ldirildi, eski karta bog''landi' else 'XATO: mijoz birlashtirish' end;
-- birlashtirilgan kartaga yangi buyurtma — asosiyga yo'naltiriladi
insert into orders (company_id, customer_id) values (:'cid', :'cust2') returning customer_id as oc \gset
select case when :'oc' = :'cust' then 'OK: eski kartaga buyurtma asosiy mijozga yo''naltirildi' else 'XATO: yo''naltirilmadi' end;
-- endi eski raqamli yangi mijoz ochsa bo'ladi (eski karta faol emas)
select case when count(*) = 1 then 'OK: ro''yxatda bitta mijoz' else 'XATO: ro''yxatda ' || count(*) end
from customer_overview where company_id = :'cid';
select case when leads_count = 2 and open_leads = 2 and first_source = 'instagram'
            then 'OK: customer_overview ko''rsatkichlari' else 'XATO: overview ' || leads_count || '/' || open_leads || '/' || first_source end
from customer_overview where id = :'cust';
reset role;

-- 8) Sotuvchi mijoz birlashtira olmaydi (orders.view_all yo'q)
select as_user('00000000-0000-0000-0000-000000000002');
do $$ begin
  perform merge_customers(
    (select id from customers where full_name = 'Bilol Egamov' and company_id = (select company_id from members where full_name = 'D Sotuvchi')),
    (select id from customers where full_name = 'B. Egamov' and company_id = (select company_id from members where full_name = 'D Sotuvchi')));
  raise notice 'XATO: sotuvchi mijozlarni birlashtirdi';
exception when insufficient_privilege then raise notice 'OK: sotuvchi mijozlarni birlashtira olmadi'; end $$;
reset role;
