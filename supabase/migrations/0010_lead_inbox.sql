-- =====================================================================
-- 0010: Universal lid qabul qiluvchi havola (Make, Albato, Zapier, sayt formasi...)
--   Har kompaniyaga maxfiy havola: /api/leads/in/<token>
-- =====================================================================

create table lead_inbox (
  company_id       uuid primary key references companies(id) on delete cascade,
  token            text not null unique default encode(extensions.gen_random_bytes(18), 'hex'),
  default_assignee uuid references members(id) on delete set null,
  leads_count      integer not null default 0,
  last_lead_at     timestamptz,
  created_at       timestamptz not null default now()
);
alter table lead_inbox enable row level security;
create policy lead_inbox_select on lead_inbox for select using (has_perm(company_id, 'team.manage'));
revoke all on lead_inbox from anon, authenticated;
grant select on lead_inbox to authenticated;

create or replace function inbox_ingest_lead(
  p_token     text,
  p_name      text,
  p_phone     text,
  p_interest  text,
  p_source    text,
  p_external  text
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  ib     lead_inbox;
  v_id   uuid;
  v_src  lead_source;
  v_name text := nullif(trim(coalesce(p_name, '')), '');
  v_ext  text := nullif(trim(coalesce(p_external, '')), '');
begin
  select * into ib from lead_inbox where token = p_token;
  if not found then raise exception 'Noto''g''ri havola'; end if;

  if v_ext is not null then
    select id into v_id from leads where company_id = ib.company_id and external_id = v_ext;
    if found then return v_id; end if;
  end if;

  v_src := case lower(coalesce(p_source, ''))
             when 'instagram' then 'instagram' when 'ig' then 'instagram'
             when 'facebook' then 'facebook'   when 'fb' then 'facebook'
             when 'telegram' then 'telegram'   when 'tiktok' then 'tiktok'
             when 'youtube' then 'youtube'     when 'phone' then 'phone'
             when 'referral' then 'referral'
             else 'other' end::lead_source;

  insert into leads (company_id, full_name, phone, source, interest, assigned_to, external_id)
  values (ib.company_id, coalesce(v_name, 'Yangi lid'), nullif(p_phone, ''), v_src, nullif(p_interest, ''),
          (select m.id from members m where m.id = ib.default_assignee and m.is_active), v_ext)
  returning id into v_id;

  update lead_inbox set leads_count = leads_count + 1, last_lead_at = now() where company_id = ib.company_id;

  if not exists (select 1 from leads where id = v_id and assigned_to is not null) then
    perform _notify_staff(ib.company_id, 'leads.view_all',
      format(E'🎯 Yangi lid: <b>%s</b>%s%s',
             _h(coalesce(v_name, 'Yangi lid')),
             case when nullif(p_phone, '') is not null then E'\n☎ ' || p_phone else '' end,
             case when nullif(p_interest, '') is not null then E'\n' || _h(left(p_interest, 300)) else '' end),
      'lead', v_id);
  end if;
  return v_id;
end $$;

revoke execute on function inbox_ingest_lead(text, text, text, text, text, text) from public, anon, authenticated;
grant execute on function inbox_ingest_lead(text, text, text, text, text, text) to service_role;
