-- =====================================================================
-- Mebel CRM — 0002: lidlar moduli
--   * lead_events: lid tarixi (izoh, qo'ng'iroq, bosqich o'zgarishi, biriktirish)
--   * bosqich va mas'ul o'zgarganda tarixga avtomatik yoziladi
--   * find_by_phone: dublikat tekshiruvi (boshqa sotuvchining lidi ham aniqlanadi)
--   * win_lead: lidni yutish — mijoz yaratib bog'laydi
-- =====================================================================

create index if not exists leads_company_phone_idx on leads (company_id, phone);
create index if not exists leads_next_contact_idx on leads (company_id, next_contact_at)
  where stage not in ('won', 'lost');

create type lead_event_kind as enum ('created', 'note', 'call', 'stage', 'assign');

create table lead_events (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null references companies(id) on delete cascade,
  lead_id     uuid not null references leads(id) on delete cascade,
  kind        lead_event_kind not null,
  body        text,
  from_stage  lead_stage,
  to_stage    lead_stage,
  author_id   uuid references members(id) on delete set null,
  created_at  timestamptz not null default now()
);
create index on lead_events (lead_id, created_at desc);

alter table lead_events enable row level security;

-- Lidni ko'ra olgan odam uning tarixini ham ko'radi (leads RLS'i ishlaydi)
create policy "lid tarixi: ko'rish" on lead_events
  for select to authenticated
  using (exists (select 1 from leads l where l.id = lead_id));

-- Izoh va qo'ng'iroq yozish: leads.edit + lid ko'rinishi kerak. Tahrirlash/o'chirish yo'q.
create policy "lid tarixi: izoh qo'shish" on lead_events
  for insert to authenticated
  with check (
    kind in ('note', 'call')
    and has_perm(company_id, 'leads.edit')
    and exists (select 1 from leads l where l.id = lead_id)
    and author_id = current_member_id(company_id)
  );

-- Bosqich va mas'ul o'zgarishlari avtomatik yoziladi
create or replace function leads_track_events()
returns trigger language plpgsql security definer set search_path = public as $$
declare me uuid := current_member_id(new.company_id);
begin
  if tg_op = 'INSERT' then
    insert into lead_events (company_id, lead_id, kind, to_stage, author_id)
    values (new.company_id, new.id, 'created', new.stage, me);
    return null;
  end if;

  if new.stage is distinct from old.stage then
    insert into lead_events (company_id, lead_id, kind, from_stage, to_stage, body, author_id)
    values (new.company_id, new.id, 'stage', old.stage, new.stage,
            case when new.stage = 'lost' then new.lost_reason end, me);
  end if;

  if new.assigned_to is distinct from old.assigned_to then
    insert into lead_events (company_id, lead_id, kind, body, author_id)
    values (new.company_id, new.id, 'assign',
            coalesce((select full_name from members where id = new.assigned_to), 'Hech kim'), me);
  end if;
  return null;
end $$;

create trigger leads_track_events
  after insert or update of stage, assigned_to on leads
  for each row execute function leads_track_events();

-- Qayta ochilgan lidda eski rad etish sababi qolmasin
create or replace function leads_clear_lost_reason()
returns trigger language plpgsql as $$
begin
  if new.stage <> 'lost' then new.lost_reason := null; end if;
  return new;
end $$;
create trigger leads_clear_lost_reason
  before update of stage on leads
  for each row execute function leads_clear_lost_reason();

-- ---------------------------------------------------------------------
-- Dublikat tekshiruvi.
-- Sotuvchi boshqalarning lidlarini ko'rmaydi, lekin "bu raqam allaqachon Sardorda"
-- deb bilishi kerak — aks holda bitta mijozga ikki sotuvchi qo'ng'iroq qiladi.
-- Faqat minimal ma'lumot qaytadi: kimda, qaysi bosqichda, mijozmi.
-- ---------------------------------------------------------------------
create or replace function find_by_phone(p_company uuid, p_phone text)
returns table (
  kind          text,     -- 'lead' | 'customer'
  record_id     uuid,
  full_name     text,
  stage         lead_stage,
  assignee_name text,
  is_mine       boolean,
  can_open      boolean
)
language plpgsql stable security definer set search_path = public as $$
declare digits text := right(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g'), 9);
begin
  if not is_member(p_company) or length(digits) < 9 then
    return;
  end if;

  return query
    select 'lead'::text, l.id, l.full_name, l.stage, m.full_name,
           l.assigned_to = current_member_id(p_company),
           has_perm(p_company, 'leads.view_all') or l.assigned_to = current_member_id(p_company)
    from leads l
    left join members m on m.id = l.assigned_to
    where l.company_id = p_company
      and right(regexp_replace(coalesce(l.phone, ''), '\D', '', 'g'), 9) = digits
    union all
    select 'customer'::text, c.id, c.full_name, null::lead_stage, null::text, false,
           has_perm(p_company, 'orders.view_all')
    from customers c
    where c.company_id = p_company
      and right(regexp_replace(c.phone, '\D', '', 'g'), 9) = digits;
end $$;

-- ---------------------------------------------------------------------
-- Lidni yutish: mijoz (yo'q bo'lsa) yaratiladi va lidga bog'lanadi.
-- security invoker: chaqiruvchining RLS ruxsatlari bilan ishlaydi.
-- ---------------------------------------------------------------------
create or replace function win_lead(p_lead uuid)
returns uuid language plpgsql security invoker set search_path = public as $$
declare
  l    leads;
  cust uuid;
begin
  select * into l from leads where id = p_lead;  -- RLS: ko'rinmasa topilmaydi
  if not found then
    raise exception 'Lid topilmadi yoki ruxsat yo''q';
  end if;
  if l.phone is null then
    raise exception 'Mijoz yaratish uchun telefon raqami kerak';
  end if;

  cust := l.customer_id;
  if cust is null then
    select id into cust from customers
    where company_id = l.company_id
      and right(regexp_replace(phone, '\D', '', 'g'), 9)
        = right(regexp_replace(l.phone, '\D', '', 'g'), 9)
    limit 1;
  end if;
  if cust is null then
    insert into customers (company_id, full_name, phone, notes)
    values (l.company_id, l.full_name, l.phone, l.interest)
    returning id into cust;
  end if;

  update leads set stage = 'won', customer_id = cust where id = p_lead;
  return cust;
end $$;
