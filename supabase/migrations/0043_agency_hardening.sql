-- 0043 — AI Agentlik: QA audit P1-02, P1-03, P1-04, P1-06, P2-01 tuzatishlari.
--
-- Bu migratsiya YANGI versiya (0040/0041 qayta qo'llanmaydi). Ma'lumot o'chirmaydi,
-- jadval tashlamaydi; faqat ustun/indeks/funksiya qo'shadi yoki almashtiradi.
--
--  P1-02  Idempotentlik kaliti doirasi: kompaniya + muhit (environment) + TEST/real.
--         Avval TEST va real buyruq bir xil kalitni bo'lishardi → real buyruq TEST topshiriqni
--         "takror" deb qaytarardi (va aksincha). Endi noyoblik (company, environment, is_test, key).
--         Reja (ota + bolalar) bitta tranzaksiyada yaratiladi: ai_create_plan().
--  P1-03  Hosila yozuvlar TEST belgisini otadan oladi: bola topshiriq, audit, xato, tashqi amal.
--  P1-04  Xarajat yozuvlari TEST/real va sintetik/haqiqiy ajratiladi (ai_usage_summary).
--  P1-06  Lease (ijara) + lease_id: ikki ishchi bitta topshiriqni yakunlay olmaydi; muddati
--         o'tgan lease tiklanadi; urinishlar tugasa FAILED + dead_letter_at (qo'lda ko'rish);
--         deterministik xato qayta urinilmaydi (BLOCKED); CANCELLED holati.
--  P2-01  ai_agent_runtime(): har agent bo'yicha haqiqiy holat ma'lumotlari.

alter type ai_task_status add value if not exists 'CANCELLED';

-- ---------------------------------------------------------------------
-- 1. Ustunlar
-- ---------------------------------------------------------------------
alter table ai_tasks add column if not exists environment    text not null default 'production'
  check (environment in ('production', 'preview', 'development', 'test'));
alter table ai_tasks add column if not exists lease_id       uuid;
alter table ai_tasks add column if not exists error_kind     text
  check (error_kind is null or error_kind in ('TRANSIENT', 'VALIDATION', 'CONFIG', 'TIMEOUT', 'GUARD', 'CANCELLED', 'EXHAUSTED'));
alter table ai_tasks add column if not exists dead_letter_at timestamptz;
alter table ai_tasks add column if not exists source_request text;

alter table ai_audit_log        add column if not exists is_test boolean not null default false;
alter table ai_errors           add column if not exists is_test boolean not null default false;
alter table ai_external_actions add column if not exists is_test boolean not null default false;

-- Idempotentlik: eski (company_id, idempotency_key) o'rniga to'liq doira
alter table ai_tasks drop constraint if exists ai_tasks_company_id_idempotency_key_key;
create unique index if not exists ai_tasks_idem_scope_uidx
  on ai_tasks (company_id, environment, is_test, idempotency_key) where idempotency_key is not null;
create index if not exists ai_tasks_lease_idx on ai_tasks (locked_until) where status = 'IN_PROGRESS';

-- ---------------------------------------------------------------------
-- 2. Kontekst merosi: bola topshiriq otaning TEST/muhit kontekstini oladi (front pasaytira olmaydi)
--    Trigger nomi "ai_tasks_a_..." — ai_tasks_code dan OLDIN ishlaydi (Task ID prefiksi uchun).
-- ---------------------------------------------------------------------
create or replace function ai_tasks_inherit_ctx()
returns trigger language plpgsql set search_path = public as $$
declare p ai_tasks;
begin
  if new.parent_id is not null then
    select * into p from ai_tasks where id = new.parent_id;
    if found then
      new.is_test := p.is_test;
      new.environment := p.environment;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists ai_tasks_a_inherit_ctx on ai_tasks;
create trigger ai_tasks_a_inherit_ctx before insert on ai_tasks for each row execute function ai_tasks_inherit_ctx();

-- TEST topshiriq kodi "TEST-IBRAT-..." — real Task ID bilan adashtirib bo'lmaydi
create or replace function ai_tasks_set_code()
returns trigger language plpgsql security definer set search_path = public as $$
declare d date := (now() at time zone 'Asia/Tashkent')::date; k integer;
begin
  if new.code is null or new.code = '' then
    insert into ai_counters (company_id, day, n) values (new.company_id, d, 1)
    on conflict (company_id, day) do update set n = ai_counters.n + 1
    returning n into k;
    new.code := case when new.is_test then 'TEST-' else '' end
                || 'IBRAT-' || to_char(d, 'YYYYMMDD') || '-' || lpad(k::text, 3, '0');
  end if;
  if new.approval_required then
    new.approval_status := 'PENDING';
  end if;
  if not new.approval_required then
    new.approval_status := 'NOT_REQUIRED';
  end if;
  if new.status not in ('BACKLOG', 'READY') then
    raise exception 'Yangi topshiriq faqat BACKLOG yoki READY holatida yaratiladi';
  end if;
  if new.parent_id is not null and not exists (
    select 1 from ai_tasks where id = new.parent_id and company_id = new.company_id
  ) then
    raise exception 'Ota topshiriq boshqa kompaniyaniki';
  end if;
  return new;
end $$;

-- Hosila yozuvlar: task_id bo'lsa TEST belgisi topshiriqdan (P1-03)
create or replace function ai_inherit_task_test()
returns trigger language plpgsql set search_path = public as $$
declare v boolean;
begin
  if new.task_id is not null then
    select is_test into v from ai_tasks where id = new.task_id;
    if found then new.is_test := v; end if;
  end if;
  return new;
end $$;
drop trigger if exists ai_audit_inherit_test on ai_audit_log;
create trigger ai_audit_inherit_test before insert on ai_audit_log for each row execute function ai_inherit_task_test();
drop trigger if exists ai_errors_inherit_test on ai_errors;
create trigger ai_errors_inherit_test before insert on ai_errors for each row execute function ai_inherit_task_test();
drop trigger if exists ai_external_inherit_test on ai_external_actions;
create trigger ai_external_inherit_test before insert on ai_external_actions for each row execute function ai_inherit_task_test();

-- ---------------------------------------------------------------------
-- 3. Holat mashinasi: CANCELLED (yakuniy) qo'shildi; qolgan qoidalar 0040 dagidek
-- ---------------------------------------------------------------------
create or replace function ai_tasks_guard()
returns trigger language plpgsql set search_path = public as $$
declare ok boolean;
begin
  new.updated_at := now();
  if new.company_id <> old.company_id or new.code <> old.code then
    raise exception 'Task ID va kompaniyani o''zgartirib bo''lmaydi';
  end if;
  if new.is_test is distinct from old.is_test or new.environment is distinct from old.environment then
    raise exception 'Topshiriq kontekstini (TEST/muhit) o''zgartirib bo''lmaydi';
  end if;
  if new.approval_status is distinct from old.approval_status
     and coalesce(current_setting('ai.deciding', true), '') <> 'on' then
    raise exception 'Tasdiq holatini faqat Boss qarori (ai_decide_task) o''zgartiradi';
  end if;
  if old.approval_required and not new.approval_required then
    raise exception 'Tasdiq talabini olib tashlab bo''lmaydi';
  end if;
  if new.approval_required and not old.approval_required then
    new.approval_status := 'PENDING';
  end if;

  if new.status <> old.status then
    ok := case old.status::text
      when 'BACKLOG'     then new.status::text in ('READY', 'BLOCKED', 'CANCELLED')
      when 'READY'       then new.status::text in ('IN_PROGRESS', 'BLOCKED', 'BACKLOG', 'CANCELLED')
      when 'IN_PROGRESS' then new.status::text in ('REVIEW', 'READY', 'FAILED', 'BLOCKED', 'CANCELLED')
      when 'REVIEW'      then new.status::text in ('APPROVAL', 'DONE', 'READY', 'FAILED', 'BLOCKED', 'CANCELLED')
      when 'APPROVAL'    then new.status::text in ('DONE', 'READY', 'BLOCKED', 'CANCELLED')
      when 'FAILED'      then new.status::text in ('READY', 'CANCELLED')
      when 'BLOCKED'     then new.status::text in ('READY', 'BACKLOG', 'CANCELLED')
      else false              -- DONE, CANCELLED — yakuniy
    end;
    if not ok then
      raise exception 'Ruxsat etilmagan o''tish: % → %', old.status, new.status;
    end if;
    if new.status = 'IN_PROGRESS' and _ai_paused(new.company_id) then
      raise exception 'Agentlik to''xtatilgan (favqulodda to''xtatish yoqilgan)';
    end if;
    if new.status = 'DONE' then
      if new.output is null or new.output = '{}'::jsonb then
        raise exception 'Natijasiz topshiriqni DONE qilib bo''lmaydi';
      end if;
      if new.approval_required and new.approval_status <> 'APPROVED' then
        raise exception 'Boss tasdig''isiz DONE qilib bo''lmaydi';
      end if;
    end if;
    if new.status = 'APPROVAL' and not new.approval_required then
      raise exception 'Bu topshiriq tasdiq talab qilmaydi';
    end if;
    if new.status = 'READY' and old.status = 'FAILED' and new.attempts >= new.max_attempts then
      raise exception 'Urinishlar tugagan (% / %)', new.attempts, new.max_attempts;
    end if;
    if new.status <> 'IN_PROGRESS' then
      new.locked_until := null;
      new.lease_id := null;
    end if;
  end if;
  return new;
end $$;

-- ---------------------------------------------------------------------
-- 4. Reja yaratish — atomar, idempotent (P1-02)
--    p_steps: [{step, agent, title, description, kpi, priority, approval_required, depends_on:[step]}]
-- ---------------------------------------------------------------------
create or replace function ai_create_plan(p_company uuid, p_environment text, p_is_test boolean,
                                          p_key text, p_parent jsonb, p_steps jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  pid uuid; s jsonb; cid uuid; deps uuid[]; ids jsonb := '{}'::jsonb;
begin
  if p_key is null or length(p_key) < 8 then raise exception 'Idempotentlik kaliti kerak'; end if;
  insert into ai_tasks (company_id, agent_code, title, description, input, status, priority, kpi,
                        idempotency_key, is_test, environment, created_by, source_request)
  values (p_company, 'CEO', p_parent ->> 'title', p_parent ->> 'description', coalesce(p_parent -> 'input', '{}'),
          'BACKLOG', coalesce(p_parent ->> 'priority', 'P1')::ai_priority, p_parent ->> 'kpi',
          p_key, p_is_test, p_environment, coalesce(p_parent ->> 'created_by', 'boss'), p_parent ->> 'source_request')
  on conflict (company_id, environment, is_test, idempotency_key) where idempotency_key is not null do nothing
  returning id into pid;

  if pid is null then
    select id into pid from ai_tasks
    where company_id = p_company and environment = p_environment and is_test = p_is_test and idempotency_key = p_key;
    return jsonb_build_object('parent_id', pid, 'duplicate', true);
  end if;

  for s in select * from jsonb_array_elements(p_steps) order by (value ->> 'step')::int loop
    select coalesce(array_agg((ids ->> d)::uuid), '{}') into deps
    from jsonb_array_elements_text(coalesce(s -> 'depends_on', '[]')) d;
    if array_position(deps, null) is not null then raise exception 'Bog''liqlik topilmadi: %', s -> 'depends_on'; end if;
    insert into ai_tasks (company_id, parent_id, agent_code, title, description, input, status, priority, kpi,
                          approval_required, created_by)
    values (p_company, pid, s ->> 'agent', s ->> 'title', s ->> 'description',
            coalesce(p_parent -> 'child_input', '{}') || jsonb_build_object('step', (s ->> 'step')::int, 'depends_on', to_jsonb(deps)),
            case when cardinality(deps) > 0 then 'BACKLOG' else 'READY' end::ai_task_status,
            coalesce(s ->> 'priority', 'P1')::ai_priority, s ->> 'kpi',
            coalesce((s ->> 'approval_required')::boolean, false), 'ceo')
    returning id into cid;
    ids := ids || jsonb_build_object(s ->> 'step', cid);
  end loop;
  return jsonb_build_object('parent_id', pid, 'duplicate', false);
end $$;

-- ---------------------------------------------------------------------
-- 5. Navbat: lease bilan olish, tiklash, yakunlash (P1-06)
-- ---------------------------------------------------------------------
drop function if exists ai_claim_tasks(int);
create or replace function ai_claim_tasks(p_limit int default 5, p_lease_seconds int default 120,
                                          p_environment text default null)
returns setof ai_tasks language plpgsql security definer set search_path = public as $$
begin
  perform set_config('ai.actor', 'system', true);
  -- Lease muddati o'tgan IN_PROGRESS: urinish qolsa READY (kechikish bilan), aks holda FAILED (dead-letter)
  update ai_tasks set
    status = case when attempts < max_attempts then 'READY'::ai_task_status else 'FAILED'::ai_task_status end,
    error_kind = case when attempts < max_attempts then 'TIMEOUT' else 'EXHAUSTED' end,
    dead_letter_at = case when attempts < max_attempts then null else now() end,
    error_log = coalesce(error_log || E'\n', '') || 'Ishlov muddati (lease) o''tdi',
    next_attempt_at = now() + make_interval(mins => power(2, least(attempts, 6))::int)
  where status = 'IN_PROGRESS' and locked_until < now()
    and (p_environment is null or environment = p_environment);

  return query
  update ai_tasks t set
    status = 'IN_PROGRESS', attempts = t.attempts + 1, lease_id = gen_random_uuid(),
    locked_until = now() + make_interval(secs => greatest(15, least(p_lease_seconds, 900)))
  where t.id in (
    select x.id from ai_tasks x
    where x.status = 'READY' and x.next_attempt_at <= now()
      and not _ai_paused(x.company_id)
      and (p_environment is null or x.environment = p_environment)
    order by x.priority, x.created_at
    limit greatest(1, least(p_limit, 20))
    for update skip locked
  )
  returning t.*;
end $$;

drop function if exists ai_finish_task(uuid, boolean, jsonb, text, boolean, text);
create or replace function ai_finish_task(p_task uuid, p_ok boolean, p_output jsonb default null,
                                          p_error text default null, p_blocked boolean default false,
                                          p_actor text default 'system', p_lease uuid default null,
                                          p_error_kind text default null)
returns ai_task_status language plpgsql security definer set search_path = public as $$
declare t ai_tasks; nxt ai_task_status; kind text := coalesce(p_error_kind, case when p_blocked then 'GUARD' else 'TRANSIENT' end);
begin
  select * into t from ai_tasks where id = p_task for update;
  if t.id is null or t.status <> 'IN_PROGRESS' then
    raise exception 'Topshiriq ishlovda emas (takroriy yoki bekor qilingan yakunlash rad etildi)';
  end if;
  if p_lease is not null and t.lease_id is distinct from p_lease then
    raise exception 'Lease mos emas: topshiriq boshqa ishchiga o''tgan (takroriy yakunlash rad etildi)';
  end if;
  perform set_config('ai.actor', p_actor, true);
  if p_ok then
    nxt := 'REVIEW';
    update ai_tasks set status = nxt, output = p_output, error_log = null, error_kind = null where id = p_task;
  elsif p_blocked or kind in ('VALIDATION', 'CONFIG', 'GUARD') then
    -- Deterministik xato: qayta urinish foydasiz → BLOCKED (qo'lda ko'rish)
    nxt := 'BLOCKED';
    update ai_tasks set status = nxt, output = p_output, error_log = p_error, error_kind = kind where id = p_task;
  elsif t.attempts < t.max_attempts then
    nxt := 'READY';
    update ai_tasks set status = nxt, error_log = p_error, error_kind = kind,
           next_attempt_at = now() + make_interval(mins => power(2, least(t.attempts, 6))::int)
    where id = p_task;
  else
    nxt := 'FAILED';
    update ai_tasks set status = nxt, error_log = p_error, error_kind = 'EXHAUSTED', dead_letter_at = now() where id = p_task;
  end if;
  if not p_ok then
    insert into ai_errors (company_id, task_id, agent_code, severity, message, context)
    values (t.company_id, p_task, t.agent_code, case when nxt in ('FAILED', 'BLOCKED') then 'error' else 'warning' end,
            coalesce(p_error, 'Noma''lum xato'), jsonb_build_object('attempt', t.attempts, 'next', nxt, 'kind', kind));
  end if;
  return nxt;
end $$;

-- CEO sifat nazorati: deterministik (tuzatib bo'lmaydigan) rad → BLOCKED, 3 marta qayta emas (P1-01)
drop function if exists ai_review_task(uuid, boolean, text);
create or replace function ai_review_task(p_task uuid, p_pass boolean, p_note text default null,
                                          p_retryable boolean default true)
returns ai_task_status language plpgsql security definer set search_path = public as $$
declare t ai_tasks; nxt ai_task_status;
begin
  select * into t from ai_tasks where id = p_task for update;
  if t.id is null or t.status <> 'REVIEW' then raise exception 'Topshiriq REVIEW holatida emas'; end if;
  perform set_config('ai.actor', 'ceo', true);
  if p_pass then
    nxt := case when t.approval_required then 'APPROVAL' else 'DONE' end;
    update ai_tasks set status = nxt where id = p_task;
  elsif not p_retryable then
    nxt := 'BLOCKED';
    update ai_tasks set status = nxt, error_kind = 'VALIDATION',
           error_log = 'CEO QC (qayta urinilmaydi): ' || coalesce(p_note, 'sifat o''tmadi') where id = p_task;
  elsif t.attempts < t.max_attempts then
    nxt := 'READY';
    update ai_tasks set status = nxt, output = null, next_attempt_at = now(),
           error_log = 'CEO QC: ' || coalesce(p_note, 'qayta ishlash') where id = p_task;
  else
    nxt := 'FAILED';
    update ai_tasks set status = nxt, error_kind = 'EXHAUSTED', dead_letter_at = now(),
           error_log = 'CEO QC: ' || coalesce(p_note, 'sifat o''tmadi') where id = p_task;
  end if;
  return nxt;
end $$;

-- Bekor qilish (Boss): ishlovdagi topshiriq ham — ishchining keyingi yakunlashi rad etiladi
create or replace function ai_cancel_task(p_task uuid, p_note text default null, p_actor text default 'boss')
returns ai_task_status language plpgsql security definer set search_path = public as $$
declare t ai_tasks;
begin
  select * into t from ai_tasks where id = p_task for update;
  if t.id is null then raise exception 'Topshiriq topilmadi'; end if;
  if auth.uid() is not null and not ai_can_manage(t.company_id) then raise exception 'Ruxsat yo''q'; end if;
  if t.status::text in ('DONE', 'CANCELLED') then return t.status; end if;
  perform set_config('ai.actor', p_actor, true);
  update ai_tasks set status = 'CANCELLED', error_kind = 'CANCELLED',
         error_log = coalesce(error_log || E'\n', '') || 'Bekor qilindi' || coalesce(': ' || p_note, '')
  where id = p_task;
  return 'CANCELLED';
end $$;

-- ---------------------------------------------------------------------
-- 6. Agentlar holati (P2-01) va xarajat (P1-04) — security invoker: RLS chaqiruvchiniki
-- ---------------------------------------------------------------------
create or replace function ai_agent_runtime(p_company uuid)
returns table (agent_code text, is_test boolean, pending bigint, in_progress bigint, done bigint,
               blocked bigint, failed bigint, last_run_at timestamptz, last_success_at timestamptz,
               last_error_at timestamptz, last_error text, usd_paid numeric, usd_synthetic numeric)
language sql stable security invoker set search_path = public as $$
  with ag as (
    select a.code::text as agent_code, x.is_test from ai_agents a cross join (values (false), (true)) x(is_test)
    where a.company_id = p_company
  )
  select ag.agent_code, ag.is_test,
    (select count(*) from ai_tasks t where t.company_id = p_company and t.agent_code::text = ag.agent_code and t.is_test = ag.is_test
       and t.status::text in ('BACKLOG', 'READY', 'REVIEW', 'APPROVAL')),
    (select count(*) from ai_tasks t where t.company_id = p_company and t.agent_code::text = ag.agent_code and t.is_test = ag.is_test
       and t.status::text = 'IN_PROGRESS'),
    (select count(*) from ai_tasks t where t.company_id = p_company and t.agent_code::text = ag.agent_code and t.is_test = ag.is_test
       and t.status::text = 'DONE'),
    (select count(*) from ai_tasks t where t.company_id = p_company and t.agent_code::text = ag.agent_code and t.is_test = ag.is_test
       and t.status::text = 'BLOCKED'),
    (select count(*) from ai_tasks t where t.company_id = p_company and t.agent_code::text = ag.agent_code and t.is_test = ag.is_test
       and t.status::text = 'FAILED'),
    (select max(l.created_at) from ai_audit_log l join ai_tasks t on t.id = l.task_id
      where l.company_id = p_company and t.agent_code::text = ag.agent_code and l.is_test = ag.is_test
        and l.action = 'task.status' and l.details ->> 'to' = 'IN_PROGRESS'),
    (select max(l.created_at) from ai_audit_log l join ai_tasks t on t.id = l.task_id
      where l.company_id = p_company and t.agent_code::text = ag.agent_code and l.is_test = ag.is_test
        and l.action = 'task.status' and l.details ->> 'to' = 'DONE'),
    (select max(e.created_at) from ai_errors e where e.company_id = p_company and e.agent_code::text = ag.agent_code and e.is_test = ag.is_test),
    (select e.message from ai_errors e where e.company_id = p_company and e.agent_code::text = ag.agent_code and e.is_test = ag.is_test
      order by e.created_at desc limit 1),
    -- Haqiqiy (pullik) xarajat TEST topshiriqda bo'lsa ham haqiqiy pul — alohida ko'rsatiladi, yashirilmaydi
    (select coalesce(sum((l.details ->> 'usd')::numeric), 0) from ai_audit_log l join ai_tasks t on t.id = l.task_id
      where l.company_id = p_company and t.agent_code::text = ag.agent_code and l.is_test = ag.is_test
        and l.action = 'llm.call' and coalesce((l.details ->> 'synthetic')::boolean, false) = false),
    (select coalesce(sum((l.details ->> 'usd')::numeric), 0) from ai_audit_log l join ai_tasks t on t.id = l.task_id
      where l.company_id = p_company and t.agent_code::text = ag.agent_code and l.is_test = ag.is_test
        and l.action = 'llm.call' and coalesce((l.details ->> 'synthetic')::boolean, false))
  from ag order by ag.agent_code, ag.is_test;
$$;

-- Oylik pullik AI xarajati: budjet nazorati uchun HAMMA haqiqiy chaqiruvlar (TEST ham — pul haqiqiy),
-- KPI uchun alohida real/TEST. Sintetik (mock) chaqiruvlar pul emas.
create or replace function ai_usage_summary(p_company uuid, p_from timestamptz)
returns jsonb language sql stable security invoker set search_path = public as $$
  select jsonb_build_object(
    'paid_total_usd', coalesce(sum((details ->> 'usd')::numeric) filter (where not coalesce((details ->> 'synthetic')::boolean, false)), 0),
    'paid_real_usd',  coalesce(sum((details ->> 'usd')::numeric) filter (where not coalesce((details ->> 'synthetic')::boolean, false) and not is_test), 0),
    'paid_test_usd',  coalesce(sum((details ->> 'usd')::numeric) filter (where not coalesce((details ->> 'synthetic')::boolean, false) and is_test), 0),
    'synthetic_usd',  coalesce(sum((details ->> 'usd')::numeric) filter (where coalesce((details ->> 'synthetic')::boolean, false)), 0),
    'calls',          count(*))
  from ai_audit_log where company_id = p_company and action = 'llm.call' and created_at >= p_from;
$$;

-- ---------------------------------------------------------------------
-- 7. Ruxsatlar
-- ---------------------------------------------------------------------
revoke all on function ai_create_plan(uuid, text, boolean, text, jsonb, jsonb) from public, anon, authenticated;
revoke all on function ai_claim_tasks(int, int, text) from public, anon, authenticated;
revoke all on function ai_finish_task(uuid, boolean, jsonb, text, boolean, text, uuid, text) from public, anon, authenticated;
revoke all on function ai_review_task(uuid, boolean, text, boolean) from public, anon, authenticated;
grant execute on function ai_create_plan(uuid, text, boolean, text, jsonb, jsonb), ai_claim_tasks(int, int, text),
  ai_finish_task(uuid, boolean, jsonb, text, boolean, text, uuid, text), ai_review_task(uuid, boolean, text, boolean)
  to service_role;
revoke all on function ai_cancel_task(uuid, text, text) from public, anon;
grant execute on function ai_cancel_task(uuid, text, text) to authenticated, service_role;
revoke all on function ai_agent_runtime(uuid), ai_usage_summary(uuid, timestamptz) from public, anon;
grant execute on function ai_agent_runtime(uuid), ai_usage_summary(uuid, timestamptz) to authenticated, service_role;
revoke all on function ai_tasks_inherit_ctx(), ai_inherit_task_test() from public, anon, authenticated;
