-- 0043 sinovi: QA audit P1-02 (idempotentlik doirasi), P1-03 (TEST merosi), P1-04 (xarajat),
-- P1-06 (lease, tiklash, dead-letter, bekor qilish), P2-01 (agent holati).
\set ON_ERROR_STOP 1

create or replace function _assert(cond boolean, msg text) returns void language plpgsql as $$
begin
  if cond is distinct from true then raise exception 'XATO: %', msg; end if;
  raise notice 'OK: %', msg;
end $$;
grant execute on function _assert(boolean, text) to authenticated;

insert into auth.users values ('00000000-0000-0000-0000-0000000005a1') on conflict do nothing;
select as_user('00000000-0000-0000-0000-0000000005a1');
select create_company('Agentlik Q', 'Q Boss', '+998900005501') as cid \gset
select ai_ensure_agents(:'cid');
reset role;
insert into auth.users values ('00000000-0000-0000-0000-0000000005b1') on conflict do nothing;
select as_user('00000000-0000-0000-0000-0000000005b1');
select create_company('Boshqa Q', 'B Boss', '+998900005502') as cid2 \gset
reset role;
select set_config('request.jwt.claim.sub', '', false);  -- server (service_role) konteksti: auth.uid() yo'q

-- ====================================================================
-- P1-02: bir xil kalit — TEST va real alohida; takror; boshqa kompaniya; boshqa muhit
-- ====================================================================
select ai_create_plan(:'cid', 'production', true, 'kalit-0001-abc', '{"title":"TEST kampaniya"}',
  '[{"step":1,"agent":"ANALYST","title":"Tahlil qadami"},{"step":2,"agent":"CONTENT","title":"Kontent qadami","depends_on":[1]}]') ->> 'parent_id' as tp \gset
select ai_create_plan(:'cid', 'production', false, 'kalit-0001-abc', '{"title":"REAL kampaniya"}',
  '[{"step":1,"agent":"ANALYST","title":"Tahlil qadami"}]') as rp_json \gset
select (:'rp_json'::jsonb ->> 'parent_id') as rp \gset
select _assert(not (:'rp_json'::jsonb ->> 'duplicate')::boolean and :'rp'::uuid <> :'tp'::uuid,
               'P1-02 bir xil kalit: real buyruq TEST topshiriqni qaytarmadi (alohida topshiriq)');
select _assert((ai_create_plan(:'cid', 'production', true, 'kalit-0001-abc', '{"title":"Takror sinovi"}', '[]') ->> 'parent_id')::uuid = :'tp'::uuid,
               'P1-02 TEST takror → o''sha TEST topshiriq (duplicate)');
select _assert((ai_create_plan(:'cid', 'production', true, 'kalit-0001-abc', '{"title":"Takror sinovi"}', '[]') ->> 'duplicate')::boolean,
               'P1-02 takror yetkazish (duplicate delivery) yangi topshiriq yaratmadi');
select _assert((ai_create_plan(:'cid', 'preview', true, 'kalit-0001-abc', '{"title":"Takror sinovi"}', '[]') ->> 'parent_id')::uuid <> :'tp'::uuid,
               'P1-02 boshqa muhit (preview) — alohida doira');
select _assert((ai_create_plan(:'cid2', 'production', true, 'kalit-0001-abc', '{"title":"Takror sinovi"}', '[]') ->> 'parent_id')::uuid <> :'tp'::uuid,
               'P1-02 boshqa kompaniya (workspace) — alohida doira');
select _assert(count(*) = 3, 'P1-02 TEST reja: ota + 2 bola, bittadan (atomar)') from ai_tasks where id = :'tp' or parent_id = :'tp';
select _assert(code like 'TEST-IBRAT-%', 'P1-02 TEST Task ID prefiksi: ' || code) from ai_tasks where id = :'tp';
select _assert(code like 'IBRAT-%', 'P1-02 real Task ID prefiksisiz: ' || code) from ai_tasks where id = :'rp';
-- Atomarlik: noto'g'ri qadam — hech narsa qolmaydi
do $$ begin
  perform ai_create_plan((select id from companies where name = 'Agentlik Q'), 'production', false, 'kalit-buzuq-001',
    '{"title":"Buzuq"}', '[{"step":1,"agent":"YOQ_AGENT","title":"Tahlil qadami"}]');
  raise exception 'XATO: buzuq reja qabul qilindi';
exception when others then
  if sqlerrm like 'XATO:%' then raise; end if;
  raise notice 'OK: P1-02 buzuq reja rad etildi';
end $$;
select _assert(count(*) = 0, 'P1-02 buzuq rejadan yarim yozuv qolmadi') from ai_tasks where idempotency_key = 'kalit-buzuq-001';

-- ====================================================================
-- P1-03: bola topshiriq va hosila yozuvlar otaning TEST belgisini oladi
-- ====================================================================
insert into ai_tasks (company_id, parent_id, agent_code, title, is_test)
values (:'cid', :'tp', 'COPY', 'Bola — front false yubordi', false) returning id as kid, is_test as kid_test \gset
select _assert(:'kid_test'::boolean, 'P1-03 TEST ota → bola TEST (front false yuborsa ham)');
select _assert(bool_and(is_test), 'P1-03 TEST topshiriq audit yozuvlari TEST') from ai_audit_log where task_id = :'kid';
insert into ai_errors (company_id, task_id, agent_code, severity, message) values (:'cid', :'kid', 'COPY', 'warning', 'sinov');
select _assert(is_test, 'P1-03 TEST topshiriq xato yozuvi TEST') from ai_errors where task_id = :'kid';
do $$ begin
  update ai_tasks set is_test = false where title = 'Bola — front false yubordi';
  raise exception 'XATO: TEST belgisi o''zgardi';
exception when others then
  if sqlerrm like 'XATO:%' then raise; end if;
  raise notice 'OK: P1-03 topshiriq TEST konteksti o''zgarmas';
end $$;

-- ====================================================================
-- P1-06: lease, takroriy yakunlash, muddati o'tgan lease, dead-letter, deterministik xato, bekor qilish
-- ====================================================================
update ai_tasks set status = 'BLOCKED' where company_id in (:'cid', :'cid2') and status = 'READY';
insert into ai_tasks (company_id, agent_code, title, max_attempts) values (:'cid', 'SEO', 'Lease sinovi', 2) returning id as lt \gset
select lease_id as l1 from ai_claim_tasks(5, 60) where id = :'lt' \gset
select _assert(:'l1' <> '', 'P1-06 olishda lease_id berildi');
select _assert(count(*) = 0, 'P1-06 ishlovdagi topshiriqni ikkinchi ishchi ololmaydi') from ai_claim_tasks(5, 60) where id = :'lt';
do $$ begin
  perform ai_finish_task((select id from ai_tasks where title = 'Lease sinovi'), true, '{"summary":"x"}'::jsonb,
                         p_lease => gen_random_uuid());
  raise exception 'XATO: begona lease bilan yakunlandi';
exception when others then
  if sqlerrm like 'XATO:%' then raise; end if;
  raise notice 'OK: P1-06 begona lease bilan yakunlash rad etildi';
end $$;
-- Lease muddati o'tdi → tiklanadi (READY), eski ishchining yakunlashi rad etiladi
update ai_tasks set locked_until = now() - interval '1 second' where id = :'lt';
select _assert(count(*) = 0, 'P1-06 tiklash chaqiruvi (boshqa topshiriq olinmadi)') from ai_claim_tasks(1, 60);
select _assert(status = 'READY' and error_kind = 'TIMEOUT' and lease_id is null, 'P1-06 muddati o''tgan lease tiklandi: ' || status)
from ai_tasks where id = :'lt';
do $$ begin
  perform ai_finish_task((select id from ai_tasks where title = 'Lease sinovi'), true, '{"summary":"kech"}'::jsonb,
                         p_lease => (select lease_id from ai_tasks where title = 'Lease sinovi'));
  raise exception 'XATO: tiklangan topshiriqni eski ishchi yakunladi';
exception when others then
  if sqlerrm like 'XATO:%' then raise; end if;
  raise notice 'OK: P1-06 eski ishchining kech yakunlashi rad etildi';
end $$;
-- Oxirgi urinish ham muddati o'tsa → FAILED + dead-letter
update ai_tasks set next_attempt_at = now() where id = :'lt';
select lease_id as l2 from ai_claim_tasks(5, 60) where id = :'lt' \gset
update ai_tasks set locked_until = now() - interval '1 second' where id = :'lt';
select _assert(count(*) = 0, 'P1-06 tiklash chaqiruvi (boshqa topshiriq olinmadi)') from ai_claim_tasks(1, 60);
select _assert(status = 'FAILED' and dead_letter_at is not null and error_kind = 'EXHAUSTED', 'P1-06 urinishlar tugadi → FAILED, dead-letter')
from ai_tasks where id = :'lt';

-- Vaqtinchalik xato → qayta urinish (kechikish bilan); deterministik → BLOCKED darhol
insert into ai_tasks (company_id, agent_code, title) values (:'cid', 'SMM', 'Xato turi') returning id as et \gset
select lease_id as l3 from ai_claim_tasks(5, 60) where id = :'et' \gset
select _assert(ai_finish_task(:'et', false, null, '503', p_lease => :'l3') = 'READY', 'P1-06 vaqtinchalik xato → READY (qayta urinish)');
select _assert(next_attempt_at > now(), 'P1-06 backoff: keyingi urinish kechiktirildi') from ai_tasks where id = :'et';
update ai_tasks set next_attempt_at = now() where id = :'et';
select lease_id as l4 from ai_claim_tasks(5, 60) where id = :'et' \gset
select _assert(ai_finish_task(:'et', false, null, 'Sxema mos emas', p_lease => :'l4', p_error_kind => 'VALIDATION') = 'BLOCKED',
               'P1-06 deterministik (VALIDATION) xato → BLOCKED, qayta urinilmaydi');

-- CEO QC: qayta urinilmaydigan rad → BLOCKED (1 marta, 3 emas)
insert into ai_tasks (company_id, agent_code, title) values (:'cid', 'COPY', 'QC rad') returning id as qt \gset
select lease_id as l5 from ai_claim_tasks(5, 60) where id = :'qt' \gset
select ai_finish_task(:'qt', true, '{"summary":"Divan 1 500 000 so''m"}', p_lease => :'l5');
select _assert(ai_review_task(:'qt', false, 'Tasdiqlanmagan narx', false) = 'BLOCKED', 'P1-01 deterministik QC rad → BLOCKED (3 marta takrorlanmaydi)');
select _assert(attempts = 1, 'P1-01 urinishlar soni 1') from ai_tasks where id = :'qt';

-- Bekor qilish: ishlovdagi topshiriq → CANCELLED, ishchining yakunlashi rad etiladi
insert into ai_tasks (company_id, agent_code, title) values (:'cid', 'TARGET', 'Bekor') returning id as ct \gset
select lease_id as l6 from ai_claim_tasks(5, 60) where id = :'ct' \gset
select _assert(ai_cancel_task(:'ct', 'Boss to''xtatdi') = 'CANCELLED', 'P1-06 ishlovdagi topshiriq bekor qilindi');
do $$ begin
  perform ai_finish_task((select id from ai_tasks where title = 'Bekor'), true, '{"summary":"x"}'::jsonb);
  raise exception 'XATO: bekor qilingan topshiriq yakunlandi';
exception when others then
  if sqlerrm like 'XATO:%' then raise; end if;
  raise notice 'OK: P1-06 bekor qilingandan keyin yakunlash rad etildi';
end $$;
do $$ begin
  update ai_tasks set status = 'READY' where title = 'Bekor';
  raise exception 'XATO: CANCELLED qayta ochildi';
exception when others then
  if sqlerrm like 'XATO:%' then raise; end if;
  raise notice 'OK: P1-06 CANCELLED — yakuniy holat';
end $$;

-- ====================================================================
-- P1-04 / P2-01: xarajat va agent holati
-- ====================================================================
select _ai_log(:'cid', :'kid', 'agent:COPY', 'llm.call', '{"usd": 0, "provider": "mock", "synthetic": true}');
select _ai_log(:'cid', :'kid', 'agent:COPY', 'llm.call', '{"usd": 0.05, "provider": "anthropic", "synthetic": false}');
select _ai_log(:'cid', :'qt', 'agent:COPY', 'llm.call', '{"usd": 0.02, "provider": "anthropic"}');
select ai_usage_summary(:'cid', now() - interval '1 hour') as us \gset
select _assert((:'us'::jsonb ->> 'paid_total_usd')::numeric = 0.07, 'P1-04 budjet: barcha haqiqiy chaqiruvlar (TEST ham) 0.07$ — yashirilmadi');
select _assert((:'us'::jsonb ->> 'paid_real_usd')::numeric = 0.02, 'P1-04 real KPI xarajati faqat real topshiriqlar: 0.02$');
select _assert((:'us'::jsonb ->> 'paid_test_usd')::numeric = 0.05, 'P1-04 TEST topshiriqdagi haqiqiy xarajat alohida: 0.05$');

select as_user('00000000-0000-0000-0000-0000000005a1');
select _assert(count(*) = 14, 'P2-01 ai_agent_runtime: 7 agent × (real, TEST)') from ai_agent_runtime(:'cid');
select _assert(blocked = 1 and usd_paid = 0.02, 'P2-01 COPY real: 1 BLOCKED, 0.02$') from ai_agent_runtime(:'cid') where agent_code = 'COPY' and not is_test;
select _assert(usd_paid = 0.05 and usd_synthetic = 0, 'P2-01 COPY TEST: haqiqiy 0.05$ ko''rinadi') from ai_agent_runtime(:'cid') where agent_code = 'COPY' and is_test;
select _assert(last_error is not null, 'P2-01 SMM oxirgi xato ko''rinadi') from ai_agent_runtime(:'cid') where agent_code = 'SMM' and not is_test;
reset role;
select set_config('request.jwt.claim.sub', '', false);
select as_user('00000000-0000-0000-0000-0000000005b1');
select _assert(count(*) = 0, 'P2-01 begona kompaniya agentlari ko''rinmaydi (RLS)') from ai_agent_runtime(:'cid');
do $$ begin
  perform ai_cancel_task((select id from ai_tasks where title = 'Xato turi'));
  raise exception 'XATO: begona foydalanuvchi bekor qildi';
exception when others then
  if sqlerrm like 'XATO:%' then raise; end if;
  raise notice 'OK: P1-06 begona foydalanuvchi bekor qila olmaydi';
end $$;
reset role;
