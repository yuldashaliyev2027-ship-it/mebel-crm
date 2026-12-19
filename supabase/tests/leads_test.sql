-- 0002 sinovi: rls_test.sql dan keyin ishlatiladi (o'sha foydalanuvchilar va kompaniya)
\set ON_ERROR_STOP 1
select id as cid from companies where name = 'Baraka Mebel' \gset
select id as owner_mid from members where user_id = '00000000-0000-0000-0000-000000000001' \gset
select id as sales_mid from members where user_id = '00000000-0000-0000-0000-000000000002' \gset

-- Egasi lid yaratadi, o'ziga biriktiradi
select as_user('00000000-0000-0000-0000-000000000001');
insert into leads (company_id, full_name, phone, source, interest, assigned_to)
values (:'cid', 'Malika', '+998 90 777-66-55', 'instagram', 'Yotoqxona to''plami', :'owner_mid');
reset role;

-- Sotuvchi o'z lidini yaratadi
select as_user('00000000-0000-0000-0000-000000000002');
insert into leads (company_id, full_name, phone, source, interest, assigned_to)
values (:'cid', 'Jasur', '998911234567', 'telegram', 'Oshxona 3.2 m', :'sales_mid')
returning id as lead_j \gset
\echo '--- Sotuvchi faqat o''z lidini ko''radi (1):'
select count(*) from leads;
\echo '--- Dublikat: Malikaning raqami boshqacha yozilgan, lekin topilishi kerak (Akmal Egasi, can_open=f):'
select kind, full_name, stage, assignee_name, is_mine, can_open from find_by_phone(:'cid', '90 777 66 55');
\echo '--- Bosqich: new -> contacted -> offer'
update leads set stage = 'contacted' where id = :'lead_j';
update leads set stage = 'offer' where id = :'lead_j';
insert into lead_events (company_id, lead_id, kind, body, author_id)
values (:'cid', :'lead_j', 'call', 'Narx yubordim, ertaga javob beradi', :'sales_mid');
-- soxta "stage" yozuvi qo'shib bo'lmasligi kerak
do $$ begin
  insert into lead_events (company_id, lead_id, kind, to_stage, author_id)
  select company_id, id, 'stage', 'won', assigned_to from leads limit 1;
  raise notice 'XATO: soxta bosqich yozuvi qo''shildi';
exception when insufficient_privilege then raise notice 'OK: soxta bosqich yozuvi rad etildi';
end $$;
-- yo'qotish sababsiz bo'lmaydi
do $$ begin
  update leads set stage = 'lost' where full_name = 'Jasur';
  raise notice 'XATO: sababsiz yo''qotildi';
exception when check_violation then raise notice 'OK: sababsiz yo''qotib bo''lmaydi';
end $$;
\echo '--- Yutish: mijoz yaratiladi'
select win_lead(:'lead_j') is not null as mijoz_yaratildi;
select stage, customer_id is not null as bogland from leads where id = :'lead_j';
\echo '--- Tarix:'
select kind, from_stage, to_stage, body from lead_events where lead_id = :'lead_j' order by created_at, kind;
reset role;

-- Egasi lidni yo'qotadi, keyin qayta ochadi: sabab tozalanadi
select as_user('00000000-0000-0000-0000-000000000001');
update leads set stage = 'lost', lost_reason = 'Narx qimmat' where full_name = 'Malika';
update leads set stage = 'new' where full_name = 'Malika';
select stage, lost_reason from leads where full_name = 'Malika';
\echo '--- Egasi hamma lidni ko''radi (2):'
select count(*) from leads;
reset role;

-- B kompaniya egasi A'ning raqamini tekshira olmaydi
select as_user('00000000-0000-0000-0000-000000000003');
\echo '--- B egasi A kompaniyasida qidirsa (0):'
select count(*) from find_by_phone(:'cid', '907776655');
reset role;
