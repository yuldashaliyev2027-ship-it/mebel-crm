-- 0040 sinovi: AI agentlik — holat mashinasi, takror, qayta urinish, tasdiq, to'xtatish, audit, RLS.
\set ON_ERROR_STOP 1

select as_user('00000000-0000-0000-0000-000000000001');
select create_company('Agentlik Test', 'Boss', '+998901118888') as cid \gset
select ai_ensure_agents(:'cid');
select case when count(*) = 7 then 'OK: 7 agent ulandi' else 'XATO: agentlar ' || count(*) end from ai_agents where company_id = :'cid';
select ai_ensure_agents(:'cid');
select case when count(*) = 7 then 'OK: takroriy ulash agent ko''paytirmadi' else 'XATO' end from ai_agents where company_id = :'cid';

-- 1) Task ID va takroriy topshiriq
insert into ai_tasks (company_id, agent_code, title, idempotency_key, is_test)
values (:'cid', 'ANALYST', 'Sinov KPI hisobi', 'k-1', true) returning id as t1, code as c1 \gset
select case when :'c1' ~ '^TEST-IBRAT-[0-9]{8}-001$' then 'OK: TEST Task ID ' || :'c1' else 'XATO: ' || :'c1' end;
do $$ begin
  insert into ai_tasks (company_id, agent_code, title, idempotency_key, is_test)
  select id, 'ANALYST', 'Takror', 'k-1', true from companies where name = 'Agentlik Test';
  raise notice 'XATO: takroriy topshiriq qabul qilindi';
exception when unique_violation then raise notice 'OK: takroriy topshiriq rad etildi'; end $$;

-- 2) Noto'g'ri o'tish va natijasiz DONE
do $$ begin
  update ai_tasks set status = 'DONE' where title = 'Sinov KPI hisobi';
  raise notice 'XATO: READY → DONE o''tdi';
exception when others then raise notice 'OK: %', sqlerrm; end $$;

-- Navbat (server) — service_role sifatida
reset role;
select count(*) as claimed from ai_claim_tasks(5) \gset
select case when :claimed = 1 then 'OK: navbatdan 1 topshiriq olindi' else 'XATO: ' || :claimed end;
select case when count(*) = 0 then 'OK: ishlovdagi topshiriq qayta olinmaydi' else 'XATO' end from ai_claim_tasks(5);

-- 3) Qayta urinish: xato → READY, kechikish bilan
select ai_finish_task(:'t1', false, null, 'API xatosi: 503') as st \gset
select case when :'st' = 'READY' and next_attempt_at > now() then 'OK: xato → READY, 2 daqiqa kechikish' else 'XATO: ' || :'st' end
from ai_tasks where id = :'t1';
do $$ begin
  perform ai_finish_task((select id from ai_tasks where title = 'Sinov KPI hisobi'), true, '{"x":1}');
  raise notice 'XATO: ishlovda bo''lmagan topshiriq yakunlandi';
exception when others then raise notice 'OK: takroriy yakunlash rad etildi'; end $$;
update ai_tasks set next_attempt_at = now() where id = :'t1';
select count(*) from ai_claim_tasks(5);
select ai_finish_task(:'t1', true, '{"kpi":{"cpl":10000}}') as st \gset
select case when :'st' = 'REVIEW' then 'OK: muvaffaqiyat → REVIEW' else 'XATO: ' || :'st' end;
select ai_review_task(:'t1', true) as st \gset
select case when :'st' = 'DONE' and attempts = 2 then 'OK: QC → DONE, 2 urinish' else 'XATO: ' || :'st' end from ai_tasks where id = :'t1';

-- 4) Urinishlar tugashi → FAILED
insert into ai_tasks (company_id, agent_code, title, max_attempts) values (:'cid', 'SEO', 'Doim yiqiladigan', 1) returning id as t2 \gset
select count(*) from ai_claim_tasks(5);
select ai_finish_task(:'t2', false, null, 'Doimiy xato') as st \gset
select case when :'st' = 'FAILED' then 'OK: urinish tugadi → FAILED' else 'XATO: ' || :'st' end;
select case when count(*) = 2 then 'OK: xatolar jurnalida 2 yozuv' else 'XATO: ' || count(*) end from ai_errors where company_id = :'cid';
do $$ begin
  update ai_tasks set status = 'READY' where title = 'Doimiy yiqiladigan';
  update ai_tasks set status = 'READY' where title = 'Doim yiqiladigan';
  raise notice 'XATO: urinishsiz qayta ochildi';
exception when others then raise notice 'OK: %', sqlerrm; end $$;

-- 5) Tasdiq: Bosssiz DONE yo'q
insert into ai_tasks (company_id, agent_code, title, approval_required) values (:'cid', 'TARGET', 'Reklama rejasi', true) returning id as t3 \gset
select count(*) from ai_claim_tasks(5);
select ai_finish_task(:'t3', true, '{"plan":"A/B"}');
select ai_review_task(:'t3', true) as st \gset
select case when :'st' = 'APPROVAL' then 'OK: tasdiq talab → APPROVAL' else 'XATO: ' || :'st' end;
do $$ begin
  update ai_tasks set status = 'DONE' where title = 'Reklama rejasi';
  raise notice 'XATO: tasdiqsiz DONE';
exception when others then raise notice 'OK: %', sqlerrm; end $$;
do $$ begin
  update ai_tasks set approval_status = 'APPROVED' where title = 'Reklama rejasi';
  raise notice 'XATO: tasdiq qo''lda qo''yildi';
exception when others then raise notice 'OK: %', sqlerrm; end $$;
do $$ begin
  update ai_tasks set approval_required = false where title = 'Reklama rejasi';
  raise notice 'XATO: tasdiq talabi olib tashlandi';
exception when others then raise notice 'OK: %', sqlerrm; end $$;

-- 5b) Yaratishda soxta tasdiq va DONE bilan tug'ilish bloklanadi
insert into ai_tasks (company_id, agent_code, title, approval_required, approval_status, status)
  values (:'cid', 'SMM', 'Soxta tasdiq', true, 'APPROVED', 'BACKLOG') returning approval_status as fake \gset
select case when :'fake' = 'PENDING' then 'OK: yaratishda APPROVED berib bo''lmaydi → PENDING' else 'XATO: ' || :'fake' end;
do $$ begin
  insert into ai_tasks (company_id, agent_code, title, status) values ((select id from companies limit 1), 'SMM', 'Tayyor tug''ilgan', 'DONE');
  raise notice 'XATO: DONE holatida yaratildi';
exception when others then raise notice 'OK: %', sqlerrm; end $$;

-- 6) Favqulodda to'xtatish
insert into ai_tasks (company_id, agent_code, title) values (:'cid', 'COPY', 'To''xtatishda kutadi') returning id as t4 \gset
select ai_set_paused(:'cid', true, 'Sinov', 'boss');
select case when count(*) = 0 then 'OK: to''xtatilganda navbat bo''sh' else 'XATO' end from ai_claim_tasks(5);
select ai_set_paused(:'cid', false, null, 'boss');
select case when count(*) = 1 then 'OK: davom ettirilganda olindi' else 'XATO' end from ai_claim_tasks(5);

-- 7) Tashqi amal: tasdiqsiz bajarilmaydi
insert into ai_external_actions (company_id, kind, target, summary, amount)
values (:'cid', 'ad_launch', 'Meta Ads', 'Sinov kampaniya', 100000) returning id as a1 \gset
do $$ begin
  update ai_external_actions set status = 'EXECUTED' where summary = 'Sinov kampaniya';
  raise notice 'XATO: tasdiqsiz reklama ishga tushdi';
exception when others then raise notice 'OK: %', sqlerrm; end $$;
do $$ begin
  update ai_external_actions set status = 'APPROVED' where summary = 'Sinov kampaniya';
  raise notice 'XATO: o''zi tasdiqladi';
exception when others then raise notice 'OK: %', sqlerrm; end $$;

-- Endi Boss (egasi) sifatida
select as_user('00000000-0000-0000-0000-000000000001');
select ai_decide_task(:'t3', true, 'Rozi', 'boss') as st \gset
select case when :'st' = 'DONE' then 'OK: Boss tasdiqladi → DONE' else 'XATO' end;
select ai_decide_action(:'a1', true) as st \gset
-- Brauzer (Boss ham) tashqi amalni to'g'ridan-to'g'ri o'zgartira olmaydi — faqat server
update ai_external_actions set status = 'EXECUTED' where id = :'a1';
select case when status = 'APPROVED' then 'OK: brauzerdan bajarib bo''lmaydi (RLS)' else 'XATO' end from ai_external_actions where id = :'a1';
select ai_set_paused(:'cid', true, 'Sinov 2');
reset role;
do $$ begin
  update ai_external_actions set status = 'EXECUTED' where summary = 'Sinov kampaniya';
  raise notice 'XATO: to''xtatilganda bajarildi';
exception when others then raise notice 'OK: %', sqlerrm; end $$;
select ai_set_paused(:'cid', false);
update ai_external_actions set status = 'EXECUTED' where id = :'a1';
select case when status = 'EXECUTED' and executed_at is not null then 'OK: tasdiqlangan amal bajarildi' else 'XATO' end from ai_external_actions where id = :'a1';
do $$ begin
  update ai_external_actions set amount = 999999999 where summary = 'Sinov kampaniya';
  raise notice 'XATO: summa o''zgardi';
exception when others then raise notice 'OK: %', sqlerrm; end $$;

-- 8) Audit o'zgarmaydi (server roli bilan ham)
do $$ begin
  delete from ai_audit_log;
  raise notice 'XATO: audit o''chirildi';
exception when others then raise notice 'OK: audit o''chmaydi'; end $$;
select case when count(*) >= 10 then 'OK: audit yozuvlari ' || count(*) else 'XATO: ' || count(*) end from ai_audit_log where company_id = :'cid';

-- 9) RLS: boshqa kompaniya va sotuvchi ko'rmaydi
reset role;
insert into auth.users (id) values ('00000000-0000-0000-0000-0000000000a9') on conflict do nothing;
insert into members (company_id, user_id, full_name, role, permissions)
values (:'cid', '00000000-0000-0000-0000-0000000000a9', 'Sotuvchi', 'sales', '{leads.edit}');
select as_user('00000000-0000-0000-0000-0000000000a9');
select case when count(*) = 0 then 'OK: sotuvchi AI topshiriqlarni ko''rmaydi' else 'XATO: ' || count(*) end from ai_tasks;
do $$ begin
  perform ai_set_paused((select company_id from members where full_name = 'Sotuvchi'), true);
  raise notice 'XATO: sotuvchi to''xtatdi';
exception when others then raise notice 'OK: sotuvchi boshqarolmaydi'; end $$;
reset role;
