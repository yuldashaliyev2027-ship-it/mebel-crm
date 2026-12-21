-- =====================================================================
-- 0040 — IBRAT AI AGENCY: 7 agent, topshiriqlar navbati, tasdiqlar, audit
--
-- Raqam 0040: 0023–0026 boshqa branchda (moliya/logistika) band.
-- Hammasi qo'shimcha: mavjud jadvallarga tegmaydi. Rollback: supabase/rollback/0040_down.sql
--
-- Asosiy qoidalar BAZA darajasida (UI'ni chetlab o'tib ham buzib bo'lmaydi):
--   * Holat mashinasi: faqat ruxsat etilgan o'tishlar (BACKLOG → READY → IN_PROGRESS → ...).
--   * DONE — faqat natija (output) bor va kerak bo'lsa Boss tasdig'i olingan bo'lsa.
--   * Takroriy topshiriq: (company_id, idempotency_key) noyob.
--   * Qayta urinish: attempts / max_attempts, eksponensial kechikish.
--   * Favqulodda to'xtatish (ai_control.paused): yangi ish boshlanmaydi, tashqi amal bajarilmaydi.
--   * Tashqi amallar (nashr, reklama, mablag', mijozga xabar, pullik API):
--     EXECUTED faqat Boss APPROVED qilgan, muddati o'tmagan va to'xtatilmagan bo'lsa.
--   * Audit jurnali: faqat qo'shiladi, o'zgartirib/o'chirib bo'lmaydi.
-- Kirish: kompaniya egasi yoki team.manage ruxsati (Boss darajasi). Tasdiqlash — faqat egasi.
-- =====================================================================

create type ai_task_status as enum ('BACKLOG', 'READY', 'IN_PROGRESS', 'REVIEW', 'APPROVAL', 'DONE', 'FAILED', 'BLOCKED');
create type ai_priority as enum ('P0', 'P1', 'P2');

-- ---------------------------------------------------------------------
-- Agentlar
-- ---------------------------------------------------------------------
create table ai_agents (
  company_id          uuid not null references companies(id) on delete cascade,
  code                text not null check (code in ('CEO', 'CONTENT', 'COPY', 'SMM', 'SEO', 'TARGET', 'ANALYST')),
  agent_id            text not null,                       -- IBRAT-CEO-001
  name                text not null,
  status              text not null default 'draft'
                      check (status in ('active', 'pilot', 'draft', 'disabled')),
  instruction_url     text,
  instruction_version text not null default '1.0',
  updated_at          timestamptz not null default now(),
  primary key (company_id, code)
);

-- Favqulodda to'xtatish va oylik budjet chegarasi (so'm). Chegara 0 = pullik amal yo'q.
create table ai_control (
  company_id        uuid primary key references companies(id) on delete cascade,
  paused            boolean not null default false,
  paused_reason     text,
  paused_at         timestamptz,
  monthly_budget    bigint not null default 0 check (monthly_budget >= 0),
  updated_at        timestamptz not null default now()
);

-- Kunlik raqamlagich: IBRAT-YYYYMMDD-XXX
create table ai_counters (
  company_id uuid not null references companies(id) on delete cascade,
  day        date not null,
  n          integer not null default 0,
  primary key (company_id, day)
);

-- ---------------------------------------------------------------------
-- Topshiriqlar
-- ---------------------------------------------------------------------
create table ai_tasks (
  id                uuid primary key default gen_random_uuid(),
  company_id        uuid not null references companies(id) on delete cascade,
  code              text not null default '',               -- Task ID: IBRAT-20261221-001
  parent_id         uuid references ai_tasks(id) on delete set null,
  agent_code        text not null check (agent_code in ('CEO', 'CONTENT', 'COPY', 'SMM', 'SEO', 'TARGET', 'ANALYST')),
  title             text not null check (length(trim(title)) between 3 and 200),
  description       text,
  input             jsonb not null default '{}'::jsonb,
  output            jsonb,
  priority          ai_priority not null default 'P1',
  status            ai_task_status not null default 'READY',
  deadline          timestamptz,
  kpi               text,
  approval_required boolean not null default false,
  approval_status   text not null default 'NOT_REQUIRED'
                    check (approval_status in ('NOT_REQUIRED', 'PENDING', 'APPROVED', 'REJECTED')),
  approval_note     text,
  error_log         text,
  attempts          integer not null default 0 check (attempts >= 0),
  max_attempts      integer not null default 3 check (max_attempts between 1 and 10),
  next_attempt_at   timestamptz not null default now(),
  locked_until      timestamptz,
  idempotency_key   text,
  is_test           boolean not null default false,
  created_by        text not null default 'boss',            -- boss / ceo / telegram / cron
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (company_id, code),
  unique (company_id, idempotency_key)
);
create index on ai_tasks (company_id, status);
create index on ai_tasks (parent_id);
create index on ai_tasks (status, next_attempt_at) where status = 'READY';

-- Audit: faqat qo'shiladi
create table ai_audit_log (
  id          bigserial primary key,
  company_id  uuid not null references companies(id) on delete cascade,
  task_id     uuid references ai_tasks(id) on delete set null,
  actor       text not null,            -- boss / ceo / agent:ANALYST / system / telegram / cron
  action      text not null,
  details     jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now()
);
create index on ai_audit_log (company_id, created_at desc);

-- Xatolar jurnali
create table ai_errors (
  id          bigserial primary key,
  company_id  uuid not null references companies(id) on delete cascade,
  task_id     uuid references ai_tasks(id) on delete set null,
  agent_code  text,
  severity    text not null default 'error' check (severity in ('info', 'warning', 'error', 'critical')),
  message     text not null,
  context     jsonb not null default '{}'::jsonb,
  resolved    boolean not null default false,
  created_at  timestamptz not null default now()
);
create index on ai_errors (company_id, created_at desc);

-- Tashqi amallar: hech biri Boss tasdig'isiz bajarilmaydi
create table ai_external_actions (
  id           uuid primary key default gen_random_uuid(),
  company_id   uuid not null references companies(id) on delete cascade,
  task_id      uuid references ai_tasks(id) on delete set null,
  kind         text not null check (kind in ('publish', 'ad_launch', 'spend', 'send_customer', 'paid_api', 'price_change')),
  target       text not null,             -- kanal / platforma / akkaunt
  summary      text not null,
  payload      jsonb not null default '{}'::jsonb,
  amount       bigint not null default 0 check (amount >= 0),
  status       text not null default 'PENDING'
               check (status in ('PENDING', 'APPROVED', 'REJECTED', 'EXECUTED', 'EXPIRED')),
  decided_at   timestamptz,
  expires_at   timestamptz not null default now() + interval '48 hours',
  executed_at  timestamptz,
  created_at   timestamptz not null default now()
);
create index on ai_external_actions (company_id, status);

-- Hisobotlar: (kompaniya, tur, davr boshi) noyob — cron ikki marta ishlasa ham bitta
create table ai_reports (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null references companies(id) on delete cascade,
  kind          text not null check (kind in ('morning', 'daily', 'weekly', 'monthly', 'analyst')),
  period_start  date not null,
  period_end    date not null,
  title         text not null,
  body          text not null,
  data          jsonb not null default '{}'::jsonb,
  is_test       boolean not null default false,
  created_at    timestamptz not null default now(),
  unique (company_id, kind, period_start, is_test)
);

-- ---------------------------------------------------------------------
-- Yordamchilar
-- ---------------------------------------------------------------------
create or replace function ai_can_manage(cid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select has_perm(cid, 'team.manage')
$$;

create or replace function _ai_paused(cid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select paused from ai_control where company_id = cid), false)
$$;

create or replace function _ai_log(p_company uuid, p_task uuid, p_actor text, p_action text, p_details jsonb default '{}'::jsonb)
returns void language sql security definer set search_path = public as $$
  insert into ai_audit_log (company_id, task_id, actor, action, details)
  values (p_company, p_task, coalesce(nullif(p_actor, ''), 'system'), p_action, coalesce(p_details, '{}'::jsonb))
$$;
revoke all on function _ai_log(uuid, uuid, text, text, jsonb) from public, anon, authenticated;

-- Task ID avtomatik (Toshkent sanasi bo'yicha)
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
create trigger ai_tasks_code before insert on ai_tasks for each row execute function ai_tasks_set_code();

-- Holat mashinasi va qoidalar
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
create trigger ai_tasks_guard before update on ai_tasks for each row execute function ai_tasks_guard();

create or replace function ai_tasks_audit()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    perform _ai_log(new.company_id, new.id, new.created_by, 'task.created',
      jsonb_build_object('code', new.code, 'agent', new.agent_code, 'status', new.status, 'title', new.title));
  elsif new.status <> old.status then
    perform _ai_log(new.company_id, new.id, coalesce(nullif(current_setting('ai.actor', true), ''), 'system'),
      'task.status', jsonb_build_object('code', new.code, 'from', old.status, 'to', new.status,
                                        'attempts', new.attempts, 'error', new.error_log));
  end if;
  return null;
end $$;
create trigger ai_tasks_audit after insert or update on ai_tasks for each row execute function ai_tasks_audit();

-- Audit jurnali o'zgarmaydi
create or replace function ai_audit_immutable()
returns trigger language plpgsql as $$
begin
  raise exception 'Audit jurnalini o''zgartirib yoki o''chirib bo''lmaydi';
end $$;
create trigger ai_audit_immutable before update or delete on ai_audit_log
  for each row execute function ai_audit_immutable();

-- Tashqi amal qo'riqchisi
create or replace function ai_external_guard()
returns trigger language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    if new.status <> 'PENDING' then
      raise exception 'Tashqi amal faqat PENDING holatida yaratiladi';
    end if;
    return new;
  end if;
  if new.status <> old.status then
    if new.status in ('APPROVED', 'REJECTED') and coalesce(current_setting('ai.deciding', true), '') <> 'on' then
      raise exception 'Tashqi amalni faqat Boss qarori (ai_decide_action) tasdiqlaydi';
    end if;
    if new.status = 'EXECUTED' then
      if old.status <> 'APPROVED' then
        raise exception 'Boss tasdig''isiz tashqi amal bajarilmaydi';
      end if;
      if now() > old.expires_at then
        raise exception 'Tasdiq muddati o''tgan — qayta tasdiq kerak';
      end if;
      if _ai_paused(new.company_id) then
        raise exception 'Agentlik to''xtatilgan — tashqi amal bloklandi';
      end if;
      new.executed_at := now();
    end if;
    if old.status in ('EXECUTED', 'REJECTED', 'EXPIRED') then
      raise exception 'Yakunlangan amalni o''zgartirib bo''lmaydi';
    end if;
  end if;
  if new.payload <> old.payload or new.amount <> old.amount or new.target <> old.target or new.kind <> old.kind then
    raise exception 'Tasdiqlangan amal tarkibini o''zgartirib bo''lmaydi — yangi so''rov yarating';
  end if;
  return new;
end $$;
create trigger ai_external_guard before insert or update on ai_external_actions
  for each row execute function ai_external_guard();

create or replace function ai_external_audit()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform _ai_log(new.company_id, new.task_id, coalesce(nullif(current_setting('ai.actor', true), ''), 'system'),
    'external.' || lower(new.status),
    jsonb_build_object('kind', new.kind, 'target', new.target, 'amount', new.amount, 'summary', new.summary));
  return null;
end $$;
create trigger ai_external_audit after insert or update of status on ai_external_actions
  for each row execute function ai_external_audit();

-- ---------------------------------------------------------------------
-- Boss amallari (RPC)
-- ---------------------------------------------------------------------

-- 7 agentni kompaniyaga ulash (takror chaqirilsa ham bir xil)
create or replace function ai_ensure_agents(p_company uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not ai_can_manage(p_company) and auth.uid() is not null then
    raise exception 'Ruxsat yo''q';
  end if;
  insert into ai_agents (company_id, code, agent_id, name, status, instruction_url) values
    (p_company, 'CEO',     'IBRAT-CEO-001',     'CEO AI',               'pilot', 'https://docs.google.com/document/d/1JDiyqxwLuyceLyBN2aF7bChGQtfHSIqzm1vUE_yLqaw'),
    (p_company, 'CONTENT', 'IBRAT-CONTENT-002', 'Content Marketing AI', 'draft', 'https://docs.google.com/document/d/1pxTtyRJybZCIKsvoDnXns_JKJZAPs1wb_V09zNePesQ'),
    (p_company, 'COPY',    'IBRAT-COPY-003',    'Copywriter AI',        'draft', 'https://docs.google.com/document/d/12Y60G8wOc6iyJT9zEADVRNyettixThRI1A2rlYPZ8Ws'),
    (p_company, 'SMM',     'IBRAT-SMM-004',     'SMM Manager AI',       'draft', 'https://docs.google.com/document/d/1l_9xldSD3KW5uKgswND96lewyFnDN3P4JJnYAcBwfwo'),
    (p_company, 'SEO',     'IBRAT-SEO-005',     'SEO Specialist AI',    'draft', 'https://docs.google.com/document/d/1JLnDdxOD4p2fTLFBKTw-d6btmNWofeXO7ks0JftxL2E'),
    (p_company, 'TARGET',  'IBRAT-TARGET-006',  'Targetolog AI',        'draft', 'https://docs.google.com/document/d/1IrL3lDIPRkbbICPHPMrWEK7LkMvS9yoTeU8pCFAo3AI'),
    (p_company, 'ANALYST', 'IBRAT-ANALYST-007', 'Marketing Analyst AI', 'active', 'https://docs.google.com/document/d/1lIN5-VSITC-bvs1jd2IwjCPEbA3MN3iuRGeYNf2I4bE')
  on conflict (company_id, code) do nothing;
  insert into ai_control (company_id) values (p_company) on conflict do nothing;
end $$;

-- Favqulodda to'xtatish / davom ettirish
create or replace function ai_set_paused(p_company uuid, p_paused boolean, p_reason text default null, p_actor text default 'boss')
returns void language plpgsql security definer set search_path = public as $$
begin
  if not ai_can_manage(p_company) and auth.uid() is not null then
    raise exception 'Ruxsat yo''q';
  end if;
  insert into ai_control (company_id, paused, paused_reason, paused_at, updated_at)
  values (p_company, p_paused, p_reason, case when p_paused then now() end, now())
  on conflict (company_id) do update
    set paused = excluded.paused, paused_reason = excluded.paused_reason,
        paused_at = excluded.paused_at, updated_at = now();
  perform _ai_log(p_company, null, p_actor, case when p_paused then 'agency.paused' else 'agency.resumed' end,
                  jsonb_build_object('reason', p_reason));
end $$;

-- Boss qarori topshiriq bo'yicha. Faqat kompaniya egasi (yoki serverda tekshirilgan Telegram admin).
create or replace function ai_decide_task(p_task uuid, p_approve boolean, p_note text default null, p_actor text default 'boss')
returns ai_task_status language plpgsql security definer set search_path = public as $$
declare t ai_tasks; result ai_task_status;
begin
  select * into t from ai_tasks where id = p_task for update;
  if t.id is null then raise exception 'Topshiriq topilmadi'; end if;
  if auth.uid() is not null and not is_owner(t.company_id) then
    raise exception 'Tasdiqlash faqat kompaniya egasiga (Boss) ruxsat etilgan';
  end if;
  if t.status <> 'APPROVAL' then
    raise exception 'Topshiriq tasdiq kutmayapti (holati: %)', t.status;
  end if;
  perform set_config('ai.deciding', 'on', true);
  perform set_config('ai.actor', p_actor, true);
  if p_approve then
    update ai_tasks set approval_status = 'APPROVED', approval_note = p_note, status = 'DONE' where id = p_task;
    result := 'DONE';
  else
    update ai_tasks set approval_status = 'PENDING', approval_note = coalesce(p_note, 'Boss rad etdi'),
                        status = 'READY', output = null, next_attempt_at = now()
    where id = p_task;
    result := 'READY';
  end if;
  perform set_config('ai.deciding', '', true);
  perform _ai_log(t.company_id, p_task, p_actor, case when p_approve then 'task.approved' else 'task.rejected' end,
                  jsonb_build_object('code', t.code, 'note', p_note));
  return result;
end $$;

create or replace function ai_decide_action(p_action uuid, p_approve boolean, p_actor text default 'boss')
returns text language plpgsql security definer set search_path = public as $$
declare a ai_external_actions;
begin
  select * into a from ai_external_actions where id = p_action for update;
  if a.id is null then raise exception 'Amal topilmadi'; end if;
  if auth.uid() is not null and not is_owner(a.company_id) then
    raise exception 'Tasdiqlash faqat kompaniya egasiga (Boss) ruxsat etilgan';
  end if;
  if a.status <> 'PENDING' then raise exception 'Amal allaqachon hal qilingan (%)', a.status; end if;
  if now() > a.expires_at then
    perform set_config('ai.deciding', 'on', true);
    update ai_external_actions set status = 'EXPIRED', decided_at = now() where id = p_action;
    perform set_config('ai.deciding', '', true);
    return 'EXPIRED';
  end if;
  perform set_config('ai.deciding', 'on', true);
  perform set_config('ai.actor', p_actor, true);
  update ai_external_actions
    set status = case when p_approve then 'APPROVED' else 'REJECTED' end,
        decided_at = now(),
        expires_at = case when p_approve then now() + interval '24 hours' else expires_at end
  where id = p_action;
  perform set_config('ai.deciding', '', true);
  return case when p_approve then 'APPROVED' else 'REJECTED' end;
end $$;

-- ---------------------------------------------------------------------
-- Navbat ishlovchisi (faqat server / service_role)
-- ---------------------------------------------------------------------

-- Tayyor topshiriqlarni olish. Osilib qolganlarini (lock muddati o'tgan) qaytaradi.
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

-- Natijani yozish. ok=false: urinish qolsa READY (kechikish 2^n daqiqa), aks holda FAILED.
-- p_blocked=true: ma'lumot/ruxsat yetishmaydi → BLOCKED (qayta urinish foydasiz).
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

-- CEO sifat nazorati natijasi: REVIEW → DONE / APPROVAL / READY (qayta ishlash)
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

revoke all on function ai_claim_tasks(int) from public, anon, authenticated;
revoke all on function ai_finish_task(uuid, boolean, jsonb, text, boolean, text) from public, anon, authenticated;
revoke all on function ai_review_task(uuid, boolean, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------
alter table ai_agents           enable row level security;
alter table ai_control          enable row level security;
alter table ai_counters         enable row level security;
alter table ai_tasks            enable row level security;
alter table ai_audit_log        enable row level security;
alter table ai_errors           enable row level security;
alter table ai_external_actions enable row level security;
alter table ai_reports          enable row level security;

create policy ai_agents_sel  on ai_agents  for select using (ai_can_manage(company_id));
create policy ai_agents_upd  on ai_agents  for update using (ai_can_manage(company_id)) with check (ai_can_manage(company_id));
create policy ai_control_sel on ai_control for select using (ai_can_manage(company_id));
create policy ai_tasks_sel   on ai_tasks   for select using (ai_can_manage(company_id));
create policy ai_tasks_ins   on ai_tasks   for insert with check (ai_can_manage(company_id));
create policy ai_tasks_upd   on ai_tasks   for update using (ai_can_manage(company_id)) with check (ai_can_manage(company_id));
create policy ai_audit_sel   on ai_audit_log for select using (ai_can_manage(company_id));
create policy ai_errors_sel  on ai_errors  for select using (ai_can_manage(company_id));
create policy ai_errors_upd  on ai_errors  for update using (ai_can_manage(company_id)) with check (ai_can_manage(company_id));
create policy ai_ext_sel     on ai_external_actions for select using (ai_can_manage(company_id));
create policy ai_ext_ins     on ai_external_actions for insert with check (ai_can_manage(company_id));
create policy ai_reports_sel on ai_reports for select using (ai_can_manage(company_id));
-- ai_control o'zgarishi va audit yozuvi — faqat RPC orqali (to'g'ridan-to'g'ri policy yo'q)

-- Ruxsatlar: 0018 dan beri funksiyalar standart yopiq — aniq beramiz
grant execute on function ai_can_manage(uuid), _ai_paused(uuid) to authenticated, service_role;
grant execute on function ai_ensure_agents(uuid), ai_set_paused(uuid, boolean, text, text),
  ai_decide_task(uuid, boolean, text, text), ai_decide_action(uuid, boolean, text) to authenticated, service_role;
grant execute on function ai_claim_tasks(int), ai_finish_task(uuid, boolean, jsonb, text, boolean, text),
  ai_review_task(uuid, boolean, text), _ai_log(uuid, uuid, text, text, jsonb) to service_role;
grant select, insert, update on ai_agents, ai_control, ai_tasks, ai_errors, ai_external_actions, ai_reports to authenticated;
grant select on ai_audit_log to authenticated;
grant all on ai_agents, ai_control, ai_counters, ai_tasks, ai_audit_log, ai_errors, ai_external_actions, ai_reports to service_role;
grant usage on sequence ai_audit_log_id_seq, ai_errors_id_seq to service_role;

-- Brauzer (anon) hech narsaga kirmaydi
revoke all on ai_agents, ai_control, ai_counters, ai_tasks, ai_audit_log, ai_errors, ai_external_actions, ai_reports from anon;
revoke execute on function ai_ensure_agents(uuid), ai_set_paused(uuid, boolean, text, text),
  ai_decide_task(uuid, boolean, text, text), ai_decide_action(uuid, boolean, text) from anon;

-- Mavjud kompaniyalarga agentlarni ulash
select ai_ensure_agents(id) from companies;
