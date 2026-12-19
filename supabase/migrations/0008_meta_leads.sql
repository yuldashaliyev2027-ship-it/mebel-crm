-- =====================================================================
-- 0008: Facebook / Instagram lid formalari (Meta Lead Ads)
--   * lead_source'ga 'facebook'
--   * leads.external_id — Meta leadgen_id, dublikatni oldini oladi
--   * meta_pages — kompaniyaga ulangan Facebook sahifalar (token faqat serverda o'qiladi)
--   * meta_ingest_lead — webhook chaqiradi (faqat service_role)
-- =====================================================================

alter type lead_source add value if not exists 'facebook';

alter table leads add column if not exists external_id text;
create unique index if not exists leads_company_external_uidx
  on leads (company_id, external_id) where external_id is not null;

create table meta_pages (
  id               uuid primary key default gen_random_uuid(),
  company_id       uuid not null references companies(id) on delete cascade,
  page_id          text not null unique,
  page_name        text,
  access_token     text not null,
  default_assignee uuid references members(id) on delete set null,
  is_active        boolean not null default true,
  leads_count      integer not null default 0,
  last_lead_at     timestamptz,
  last_error       text,
  created_at       timestamptz not null default now()
);
alter table meta_pages enable row level security;

create policy meta_pages_select on meta_pages for select
  using (has_perm(company_id, 'team.manage'));

-- Token brauzerga hech qachon chiqmasin: ustun darajasida ruxsat
revoke all on meta_pages from anon, authenticated;
grant select (id, company_id, page_id, page_name, default_assignee, is_active,
              leads_count, last_lead_at, last_error, created_at)
  on meta_pages to authenticated;

-- Jurnal triggeri ataylab yo'q: diff'ga access_token tushib qolardi.

-- Webhook'dan kelgan lidni yozish
create or replace function meta_ingest_lead(
  p_page_id    text,
  p_leadgen_id text,
  p_full_name  text,
  p_phone      text,
  p_interest   text,
  p_platform   text
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  pg      meta_pages;
  v_id    uuid;
  v_src   lead_source;
  v_name  text := nullif(trim(coalesce(p_full_name, '')), '');
begin
  select * into pg from meta_pages where page_id = p_page_id and is_active;
  if not found then
    raise exception 'Sahifa ulanmagan: %', p_page_id;
  end if;

  select id into v_id from leads where company_id = pg.company_id and external_id = p_leadgen_id;
  if found then return v_id; end if;  -- Meta bir lidni qayta yuborishi mumkin

  v_src := case when lower(coalesce(p_platform, '')) in ('ig', 'instagram')
                then 'instagram'::lead_source else 'facebook'::lead_source end;

  insert into leads (company_id, full_name, phone, source, interest, assigned_to, external_id)
  values (pg.company_id, coalesce(v_name, 'Reklama lidi'), nullif(p_phone, ''), v_src,
          nullif(p_interest, ''),
          (select m.id from members m where m.id = pg.default_assignee and m.is_active),
          p_leadgen_id)
  returning id into v_id;

  update meta_pages
     set leads_count = leads_count + 1, last_lead_at = now(), last_error = null
   where id = pg.id;

  -- Mas'ul belgilanmagan bo'lsa — lidlarni ko'ra oladiganlarning hammasiga
  if not exists (select 1 from leads where id = v_id and assigned_to is not null) then
    perform _notify_staff(pg.company_id, 'leads.view_all',
      format(E'🎯 %s reklamasidan yangi lid: <b>%s</b>%s%s',
             case when v_src = 'instagram' then 'Instagram' else 'Facebook' end,
             _h(coalesce(v_name, 'Reklama lidi')),
             case when nullif(p_phone, '') is not null then E'\n☎ ' || p_phone else '' end,
             case when nullif(p_interest, '') is not null then E'\n' || _h(left(p_interest, 300)) else '' end),
      'lead', v_id);
  end if;

  return v_id;
end $$;

revoke execute on function meta_ingest_lead(text, text, text, text, text, text) from public, anon, authenticated;
grant execute on function meta_ingest_lead(text, text, text, text, text, text) to service_role;
