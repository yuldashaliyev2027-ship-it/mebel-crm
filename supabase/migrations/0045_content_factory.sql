-- =====================================================================
-- 0045 — KONTENT FABRIKASI: 12 bosqichli konveyer (mahsulot → ... → analitika)
--
-- Hammasi qo'shimcha: mavjud jadvallarga tegmaydi. Rollback: supabase/rollback/0045_down.sql
--
-- Bosqichlar (faqat oldinga, bittadan; rad etilsa → COPY):
--   PRODUCT → AUDIENCE → IDEA → STRATEGY → COPY → SCRIPT → DESIGN → CALENDAR → QC → APPROVAL → READY → ANALYTICS
-- Baza darajasidagi qoidalar:
--   * QC → APPROVAL faqat sifat nazorati o'tgan (qc_passed) va undan keyin matn o'zgarmagan bo'lsa (qc_hash).
--   * APPROVAL → READY faqat kompaniya egasi (Boss) content_decide() orqali.
--   * APPROVAL/READY/ANALYTICS bosqichida kontent matni o'zgarmaydi (o'zgartirish uchun rad etib COPY ga qaytariladi).
--   * READY = "nashrga tayyor". Tashqi platformaga nashr bu jadvaldan BAJARILMAYDI (ai_external_actions orqali, Boss tasdig'i bilan).
--   * Analitika raqamlari faqat manbasi bilan (metrics.source) — soxta statistika kiritilmaydi.
--   * is_test o'zgarmaydi; o'chirish siyosati yo'q (yozuvlar o'chirilmaydi).
--   * Har bir bosqich o'zgarishi ai_audit_log ga yoziladi.
-- =====================================================================

create table content_items (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null references companies(id) on delete cascade,
  task_id       uuid references ai_tasks(id) on delete set null,
  product_id    uuid references products(id) on delete set null,
  platform      text not null check (platform in ('instagram', 'telegram', 'facebook', 'tiktok', 'youtube')),
  format        text not null default 'post' check (format in ('post', 'reels', 'stories', 'video', 'shorts', 'carousel')),
  title         text not null check (length(trim(title)) between 3 and 200),
  planned_date  date,
  stage         text not null default 'PRODUCT' check (stage in
                ('PRODUCT', 'AUDIENCE', 'IDEA', 'STRATEGY', 'COPY', 'SCRIPT', 'DESIGN', 'CALENDAR', 'QC', 'APPROVAL', 'READY', 'ANALYTICS')),
  data          jsonb not null default '{}'::jsonb,       -- bosqich maydonlari: product, audience, idea, strategy, copy, script, design
  qc_passed     boolean not null default false,
  qc_issues     jsonb not null default '[]'::jsonb,
  qc_hash       text,                                     -- QC paytidagi md5(data)
  reject_note   text,
  metrics       jsonb,                                    -- {"source": "...", "reach": n, ...} — faqat haqiqiy raqamlar
  is_test       boolean not null default false,
  created_by    text not null default 'boss',
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index on content_items (company_id, is_test, planned_date);
create index on content_items (company_id, stage);

create or replace function content_stage_idx(s text) returns int language sql immutable as $$
  select array_position(array['PRODUCT', 'AUDIENCE', 'IDEA', 'STRATEGY', 'COPY', 'SCRIPT', 'DESIGN', 'CALENDAR', 'QC', 'APPROVAL', 'READY', 'ANALYTICS'], s)
$$;

create or replace function content_guard()
returns trigger language plpgsql set search_path = public as $$
declare deciding boolean := coalesce(current_setting('content.deciding', true), '') = 'on';
begin
  new.updated_at := now();
  if tg_op = 'INSERT' then
    if new.stage <> 'PRODUCT' then raise exception 'Kontent PRODUCT bosqichidan boshlanadi'; end if;
    new.qc_passed := false; new.qc_hash := null; new.metrics := null;
    return new;
  end if;
  if new.is_test is distinct from old.is_test then raise exception 'TEST belgisini o''zgartirib bo''lmaydi'; end if;
  if new.company_id is distinct from old.company_id then raise exception 'Kompaniyani o''zgartirib bo''lmaydi'; end if;

  -- Matn o'zgarsa QC bekor bo'ladi
  if new.data is distinct from old.data then
    if old.stage in ('APPROVAL', 'READY', 'ANALYTICS') and not deciding then
      raise exception 'Tasdiqqa yuborilgan kontentni tahrirlab bo''lmaydi — avval rad eting (COPY ga qaytadi)';
    end if;
    new.qc_passed := false; new.qc_hash := null;
  end if;

  if new.qc_hash is distinct from old.qc_hash and new.qc_hash is not null
     and coalesce(current_setting('content.qc', true), '') <> 'on' then
    raise exception 'qc_hash faqat content_mark_qc() orqali belgilanadi';
  end if;

  if new.stage is distinct from old.stage then
    if new.stage = 'COPY' and old.stage in ('QC', 'APPROVAL') then
      null;  -- rad etish / qayta ishlash
    elsif content_stage_idx(new.stage) <> content_stage_idx(old.stage) + 1 then
      raise exception 'Bosqichni o''tkazib yuborib bo''lmaydi: % → %', old.stage, new.stage;
    end if;
    if new.stage = 'APPROVAL' and not (new.qc_passed and new.qc_hash = md5(new.data::text)) then
      raise exception 'Sifat nazorati (QC) o''tmagan — Boss tasdig''iga yuborib bo''lmaydi';
    end if;
    if new.stage = 'READY' and not deciding then
      raise exception 'Nashrga tayyor holatini faqat Boss tasdiqlaydi (content_decide)';
    end if;
    if old.stage = 'APPROVAL' and new.stage = 'COPY' and not deciding then
      raise exception 'Rad etish faqat Boss orqali (content_decide)';
    end if;
  end if;

  if new.metrics is distinct from old.metrics then
    if new.stage <> 'ANALYTICS' then raise exception 'Analitika faqat ANALYTICS bosqichida kiritiladi'; end if;
    if new.metrics is not null and length(trim(coalesce(new.metrics->>'source', ''))) < 3 then
      raise exception 'Analitika raqamlari manbasiz qabul qilinmaydi (metrics.source)';
    end if;
  end if;
  return new;
end $$;
create trigger content_guard before insert or update on content_items
  for each row execute function content_guard();

create or replace function content_audit()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    perform _ai_log(new.company_id, new.task_id, coalesce(nullif(current_setting('ai.actor', true), ''), 'boss'), 'content.created',
      jsonb_build_object('content_id', new.id, 'platform', new.platform, 'title', new.title, 'is_test', new.is_test));
  elsif new.stage is distinct from old.stage or new.metrics is distinct from old.metrics then
    perform _ai_log(new.company_id, new.task_id, coalesce(nullif(current_setting('ai.actor', true), ''), 'boss'),
      case when new.stage is distinct from old.stage then 'content.stage' else 'content.metrics' end,
      jsonb_build_object('content_id', new.id, 'from', old.stage, 'to', new.stage, 'note', new.reject_note));
  end if;
  return null;
end $$;
create trigger content_audit after insert or update on content_items
  for each row execute function content_audit();

-- QC natijasini qayd etish: hash bazada hisoblanadi (mijoz qiymat yubormaydi). RLS amal qiladi (invoker).
create or replace function content_mark_qc(p_id uuid)
returns void language plpgsql security invoker set search_path = public as $$
declare n int;
begin
  perform set_config('content.qc', 'on', true);
  update content_items set qc_hash = md5(data::text) where id = p_id and stage = 'QC' and qc_passed;
  get diagnostics n = row_count;
  perform set_config('content.qc', '', true);
  if n = 0 then raise exception 'QC o''tmagan yoki kontent QC bosqichida emas'; end if;
end $$;
grant execute on function content_mark_qc(uuid) to authenticated, service_role;

-- Boss qarori: APPROVAL → READY (tasdiq) yoki → COPY (rad, sabab majburiy)
create or replace function content_decide(p_id uuid, p_approve boolean, p_note text default null)
returns text language plpgsql security definer set search_path = public as $$
declare c content_items;
begin
  select * into c from content_items where id = p_id for update;
  if c.id is null then raise exception 'Kontent topilmadi'; end if;
  if auth.uid() is not null and not is_owner(c.company_id) then
    raise exception 'Tasdiqlash faqat kompaniya egasiga (Boss) ruxsat etilgan';
  end if;
  if c.stage <> 'APPROVAL' then raise exception 'Kontent tasdiq kutmayapti (bosqich: %)', c.stage; end if;
  if not p_approve and length(trim(coalesce(p_note, ''))) < 3 then raise exception 'Rad etish sababini yozing'; end if;
  perform set_config('content.deciding', 'on', true);
  perform set_config('ai.actor', 'boss', true);
  if p_approve then
    update content_items set stage = 'READY', reject_note = null where id = p_id;
  else
    update content_items set stage = 'COPY', reject_note = p_note, qc_passed = false, qc_hash = null where id = p_id;
  end if;
  perform set_config('content.deciding', '', true);
  return case when p_approve then 'READY' else 'COPY' end;
end $$;
grant execute on function content_stage_idx(text) to authenticated, service_role;
revoke all on function content_decide(uuid, boolean, text) from public, anon;
grant execute on function content_decide(uuid, boolean, text) to authenticated, service_role;

alter table content_items enable row level security;
create policy content_sel on content_items for select using (ai_can_manage(company_id));
create policy content_ins on content_items for insert with check (ai_can_manage(company_id));
create policy content_upd on content_items for update using (ai_can_manage(company_id)) with check (ai_can_manage(company_id));
-- delete siyosati yo'q: kontent o'chirilmaydi
grant select, insert, update on content_items to authenticated;
grant all on content_items to service_role;
