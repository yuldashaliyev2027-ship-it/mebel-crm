-- AVTOMATIK GENERATSIYA: scripts/db/gen_down.py — qo'lda tahrirlamang.
-- Faqat Boss tasdig'i bilan, oldindan pg_dump zaxira olingandan keyin ishlatiladi (docs/audit/ROLLBACK_PLAN.md).
-- 0043_agency_hardening → 0040/0041 holatiga qaytarish.
-- Eslatma: enum qiymati CANCELLED Postgres'da o'chirilmaydi — CANCELLED topshiriqlar FAILED ga o'tkaziladi.
begin;

-- 0. Eski noyoblik (company_id, idempotency_key) qaytishi mumkinmi? TEST va real kalit to'qnashsa — to'xtaymiz.
do $$ begin
  if exists (select 1 from ai_tasks where idempotency_key is not null
             group by company_id, idempotency_key having count(*) > 1) then
    raise exception 'ROLLBACK TO''XTATILDI: TEST/real yoki muhitlar bo''yicha takroriy idempotency_key bor — avval qo''lda hal qiling';
  end if;
end $$;

-- 1. Yangi triggerlar va funksiyalar
drop trigger if exists ai_tasks_a_inherit_ctx on ai_tasks;
drop trigger if exists ai_audit_inherit_test on ai_audit_log;
drop trigger if exists ai_errors_inherit_test on ai_errors;
drop trigger if exists ai_external_inherit_test on ai_external_actions;
drop function if exists ai_tasks_inherit_ctx();
drop function if exists ai_inherit_task_test();
drop function if exists ai_agent_runtime(uuid);
drop function if exists ai_usage_summary(uuid, timestamptz);
drop function if exists ai_cancel_task(uuid, text, text);
drop function if exists ai_create_plan(uuid, text, boolean, text, jsonb, jsonb);
drop function if exists ai_claim_tasks(int, int, text);
drop function if exists ai_finish_task(uuid, boolean, jsonb, text, boolean, text, uuid, text);
drop function if exists ai_review_task(uuid, boolean, text, boolean);

-- 2. CANCELLED → FAILED (enum qiymati qoladi, ishlatilmaydi). Guard trigger vaqtincha o'chiriladi.
alter table ai_tasks disable trigger user;
update ai_tasks set status = 'FAILED', error_log = coalesce(error_log || E'\n', '') || 'Rollback 0043: CANCELLED → FAILED'
where status::text = 'CANCELLED';
alter table ai_tasks enable trigger user;

-- 3. Eski ta'riflar (0040 + 0041 search_path)
create or replace function ai_tasks_guard()
returns trigger language plpgsql as $$
declare ok boolean;
begin
  new.updated_at := now();
  if new.company_id <> old.company_id or new.code <> old.code then
    raise exception 'Task ID va kompaniyani o''zgartirib bo''lmaydi';
  end if;
  -- Tasdiqni faqat ai_decide_task orqali o'zgartirish mumkin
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
    ok := case old.status
      when 'BACKLOG'     then new.status in ('READY', 'BLOCKED')
      when 'READY'       then new.status in ('IN_PROGRESS', 'BLOCKED', 'BACKLOG')
      when 'IN_PROGRESS' then new.status in ('REVIEW', 'READY', 'FAILED', 'BLOCKED')
      when 'REVIEW'      then new.status in ('APPROVAL', 'DONE', 'READY', 'FAILED', 'BLOCKED')
      when 'APPROVAL'    then new.status in ('DONE', 'READY', 'BLOCKED')
      when 'FAILED'      then new.status in ('READY')
      when 'BLOCKED'     then new.status in ('READY', 'BACKLOG')
      else false              -- DONE — yakuniy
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
    end if;
  end if;
  return new;
end $$;
alter function ai_tasks_guard() set search_path = public;

create or replace function ai_tasks_set_code()
returns trigger language plpgsql security definer set search_path = public as $$
declare d date := (now() at time zone 'Asia/Tashkent')::date; k integer;
begin
  if new.code is null or new.code = '' then
    insert into ai_counters (company_id, day, n) values (new.company_id, d, 1)
    on conflict (company_id, day) do update set n = ai_counters.n + 1
    returning n into k;
    new.code := 'IBRAT-' || to_char(d, 'YYYYMMDD') || '-' || lpad(k::text, 3, '0');
  end if;
  -- Tasdiq faqat ai_decide_task orqali: yaratishda "APPROVED" berib bo'lmaydi
  if new.approval_required then
    new.approval_status := 'PENDING';
  end if;
  if not new.approval_required then
    new.approval_status := 'NOT_REQUIRED';
  end if;
  -- Yangi topshiriq faqat BACKLOG yoki READY holatida tug'iladi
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

create or replace function ai_claim_tasks(p_limit int default 5)
returns setof ai_tasks language plpgsql security definer set search_path = public as $$
begin
  perform set_config('ai.actor', 'system', true);
  -- Osilib qolgan IN_PROGRESS: urinish qolgan bo'lsa READY, aks holda FAILED
  update ai_tasks set
    status = case when attempts < max_attempts then 'READY'::ai_task_status else 'FAILED'::ai_task_status end,
    error_log = coalesce(error_log || E'\n', '') || 'Ishlov muddati o''tdi (timeout)',
    next_attempt_at = now()
  where status = 'IN_PROGRESS' and locked_until < now();

  return query
  update ai_tasks t set
    status = 'IN_PROGRESS', attempts = t.attempts + 1, locked_until = now() + interval '5 minutes'
  where t.id in (
    select x.id from ai_tasks x
    where x.status = 'READY' and x.next_attempt_at <= now()
      and not _ai_paused(x.company_id)
    order by x.priority, x.created_at
    limit greatest(1, least(p_limit, 20))
    for update skip locked
  )
  returning t.*;
end $$;

create or replace function ai_finish_task(p_task uuid, p_ok boolean, p_output jsonb default null,
                                          p_error text default null, p_blocked boolean default false,
                                          p_actor text default 'system')
returns ai_task_status language plpgsql security definer set search_path = public as $$
declare t ai_tasks; nxt ai_task_status;
begin
  select * into t from ai_tasks where id = p_task for update;
  if t.id is null or t.status <> 'IN_PROGRESS' then
    raise exception 'Topshiriq ishlovda emas (takroriy yakunlash rad etildi)';
  end if;
  perform set_config('ai.actor', p_actor, true);
  if p_ok then
    nxt := 'REVIEW';
    update ai_tasks set status = nxt, output = p_output, error_log = null where id = p_task;
  elsif p_blocked then
    nxt := 'BLOCKED';
    update ai_tasks set status = nxt, output = p_output, error_log = p_error where id = p_task;
  elsif t.attempts < t.max_attempts then
    nxt := 'READY';
    update ai_tasks set status = nxt, error_log = p_error,
           next_attempt_at = now() + make_interval(mins => power(2, t.attempts)::int)
    where id = p_task;
  else
    nxt := 'FAILED';
    update ai_tasks set status = nxt, error_log = p_error where id = p_task;
  end if;
  if not p_ok then
    insert into ai_errors (company_id, task_id, agent_code, severity, message, context)
    values (t.company_id, p_task, t.agent_code, case when nxt = 'FAILED' then 'error' else 'warning' end,
            coalesce(p_error, 'Noma''lum xato'), jsonb_build_object('attempt', t.attempts, 'next', nxt));
  end if;
  return nxt;
end $$;

create or replace function ai_review_task(p_task uuid, p_pass boolean, p_note text default null)
returns ai_task_status language plpgsql security definer set search_path = public as $$
declare t ai_tasks; nxt ai_task_status;
begin
  select * into t from ai_tasks where id = p_task for update;
  if t.id is null or t.status <> 'REVIEW' then raise exception 'Topshiriq REVIEW holatida emas'; end if;
  perform set_config('ai.actor', 'ceo', true);
  if p_pass then
    nxt := case when t.approval_required then 'APPROVAL' else 'DONE' end;
    update ai_tasks set status = nxt where id = p_task;
  elsif t.attempts < t.max_attempts then
    nxt := 'READY';
    update ai_tasks set status = nxt, output = null, next_attempt_at = now(),
           error_log = 'CEO QC: ' || coalesce(p_note, 'qayta ishlash') where id = p_task;
  else
    nxt := 'FAILED';
    update ai_tasks set status = nxt, error_log = 'CEO QC: ' || coalesce(p_note, 'sifat o''tmadi') where id = p_task;
  end if;
  return nxt;
end $$;

revoke all on function ai_claim_tasks(int), ai_finish_task(uuid, boolean, jsonb, text, boolean, text),
  ai_review_task(uuid, boolean, text) from public, anon, authenticated;
grant execute on function ai_claim_tasks(int), ai_finish_task(uuid, boolean, jsonb, text, boolean, text),
  ai_review_task(uuid, boolean, text) to service_role;

-- 4. Indekslar va ustunlar
drop index if exists ai_tasks_idem_scope_uidx;
drop index if exists ai_tasks_lease_idx;
alter table ai_tasks add constraint ai_tasks_company_id_idempotency_key_key unique (company_id, idempotency_key);
alter table ai_tasks drop column if exists environment, drop column if exists lease_id, drop column if exists error_kind,
  drop column if exists dead_letter_at, drop column if exists source_request;
alter table ai_audit_log drop column if exists is_test;
alter table ai_errors drop column if exists is_test;
alter table ai_external_actions drop column if exists is_test;

commit;
