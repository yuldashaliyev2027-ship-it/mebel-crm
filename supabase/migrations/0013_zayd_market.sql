-- =====================================================================
-- 0013: ZAYD MARKET integratsiyasi (CRM tomoni)
--   * lead_source'ga 'zayd_market'
--   * inbox_ingest_lead: p_budget (buyurtma summasi) va zayd_market manbasi
-- =====================================================================

alter type lead_source add value if not exists 'zayd_market';

drop function if exists inbox_ingest_lead(text, text, text, text, text, text);

create or replace function inbox_ingest_lead(
  p_token     text,
  p_name      text,
  p_phone     text,
  p_interest  text,
  p_source    text,
  p_external  text,
  p_budget    bigint default null
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  ib     lead_inbox;
  v_id   uuid;
  v_src  lead_source;
  v_name text := nullif(trim(coalesce(p_name, '')), '');
  v_ext  text := nullif(trim(coalesce(p_external, '')), '');
  v_lbl  text;
begin
  select * into ib from lead_inbox where token = p_token;
  if not found then raise exception 'Noto''g''ri havola'; end if;

  if v_ext is not null then
    select id into v_id from leads where company_id = ib.company_id and external_id = v_ext;
    if found then return v_id; end if;
  end if;

  v_src := case lower(replace(coalesce(p_source, ''), ' ', '_'))
             when 'instagram' then 'instagram' when 'ig' then 'instagram'
             when 'facebook' then 'facebook'   when 'fb' then 'facebook'
             when 'telegram' then 'telegram'   when 'tiktok' then 'tiktok'
             when 'youtube' then 'youtube'     when 'phone' then 'phone'
             when 'referral' then 'referral'
             when 'zayd_market' then 'zayd_market' when 'zaydmarket' then 'zayd_market'
             else 'other' end::lead_source;

  insert into leads (company_id, full_name, phone, source, interest, budget, assigned_to, external_id)
  values (ib.company_id, coalesce(v_name, 'Yangi lid'), nullif(p_phone, ''), v_src, nullif(p_interest, ''),
          case when p_budget > 0 then p_budget end,
          (select m.id from members m where m.id = ib.default_assignee and m.is_active), v_ext)
  returning id into v_id;

  update lead_inbox set leads_count = leads_count + 1, last_lead_at = now() where company_id = ib.company_id;

  if not exists (select 1 from leads where id = v_id and assigned_to is not null) then
    v_lbl := case when v_src = 'zayd_market' then '🛒 ZAYD MARKET buyurtmasi' else '🎯 Yangi lid' end;
    perform _notify_staff(ib.company_id, 'leads.view_all',
      format(E'%s: <b>%s</b>%s%s', v_lbl,
             _h(coalesce(v_name, 'Yangi lid')),
             case when nullif(p_phone, '') is not null then E'\n☎ ' || p_phone else '' end,
             case when nullif(p_interest, '') is not null then E'\n' || _h(left(p_interest, 400)) else '' end),
      'lead', v_id);
  end if;
  return v_id;
end $$;

revoke execute on function inbox_ingest_lead(text, text, text, text, text, text, bigint) from public, anon, authenticated;
grant execute on function inbox_ingest_lead(text, text, text, text, text, text, bigint) to service_role;
