-- =====================================================================
-- 0019: IBRAT BUSINESS OS — 2-bosqich: Customer 360 va dublikatlar
--   (production bazada "0018_customer_360" nomi bilan qo'llangan; repoda 0018 raqami band)
--   * phone_key — telefonning oxirgi 9 raqami (lid va mijozda), tez qidiruv
--   * Bitta raqam = bitta faol mijoz (unique index, birlashtirilganlar hisobga olinmaydi)
--   * Lid telefoni ma'lum mijoznikiga to'g'ri kelsa — avtomatik shu mijozga bog'lanadi
--   * lead_duplicates: bir xil raqamli OCHIQ lidlar juftligi
--   * merge_leads: ikki ochiq lidni bittaga birlashtirish (tarix ko'chadi, hech narsa o'chmaydi)
--   * merge_customers: ikki mijoz kartasini birlashtirish (buyurtma va lidlar ko'chadi)
--   * customer_overview: mijozlar ro'yxati uchun jamlangan ko'rsatkichlar
-- Barcha o'zgarishlar qo'shimcha (eski kod ishlashda davom etadi).
-- =====================================================================

alter type lead_event_kind add value if not exists 'merge';

-- ---------------------------------------------------------------------
-- Telefon kaliti
-- ---------------------------------------------------------------------
alter table customers
  add column if not exists phone_key   text generated always as (right(regexp_replace(phone, '\D', '', 'g'), 9)) stored,
  add column if not exists merged_into uuid references customers(id) on delete set null,
  add column if not exists merged_at   timestamptz,
  add column if not exists updated_at  timestamptz not null default now();
alter table leads
  add column if not exists phone_key   text generated always as (right(regexp_replace(coalesce(phone, ''), '\D', '', 'g'), 9)) stored,
  add column if not exists merged_into uuid references leads(id) on delete set null,
  add column if not exists merged_at   timestamptz;

create index if not exists leads_company_phone_key_idx on leads (company_id, phone_key) where length(phone_key) = 9;
create unique index if not exists customers_company_phone_key_uidx
  on customers (company_id, phone_key) where merged_into is null and length(phone_key) = 9;

drop trigger if exists customers_touch on customers;
create trigger customers_touch before update on customers for each row execute function touch_updated_at();

-- ---------------------------------------------------------------------
-- Birlashtirilgan mijozga bog'lanmasin: avtomatik asosiy kartaga yo'naltiriladi
-- ---------------------------------------------------------------------
create or replace function _redirect_merged_customer()
returns trigger language plpgsql security definer set search_path = public as $$
declare target uuid;
begin
  if new.customer_id is not null then
    select coalesce(c.merged_into, c.id) into target from customers c where c.id = new.customer_id;
    new.customer_id := coalesce(target, new.customer_id);
  end if;
  return new;
end $$;

drop trigger if exists orders_redirect_customer on orders;
create trigger orders_redirect_customer before insert or update of customer_id on orders
  for each row execute function _redirect_merged_customer();

-- Lid: mijoz yo'q bo'lsa, raqam bo'yicha mavjud mijozga bog'lanadi
create or replace function leads_link_customer()
returns trigger language plpgsql security definer set search_path = public as $$
declare target uuid;
begin
  if new.customer_id is not null then
    select coalesce(c.merged_into, c.id) into target from customers c where c.id = new.customer_id;
    new.customer_id := coalesce(target, new.customer_id);
  elsif length(right(regexp_replace(coalesce(new.phone, ''), '\D', '', 'g'), 9)) = 9 then
    select c.id into new.customer_id from customers c
    where c.company_id = new.company_id and c.merged_into is null
      and c.phone_key = right(regexp_replace(new.phone, '\D', '', 'g'), 9)
    limit 1;
  end if;
  return new;
end $$;

drop trigger if exists leads_link_customer on leads;
create trigger leads_link_customer before insert or update of phone, customer_id on leads
  for each row execute function leads_link_customer();

-- Mavjud lidlarni bog'lash (o'chirmasdan)
update leads l set customer_id = c.id
from customers c
where l.customer_id is null and c.company_id = l.company_id and c.merged_into is null
  and length(l.phone_key) = 9 and c.phone_key = l.phone_key;

-- ---------------------------------------------------------------------
-- Dublikat lidlar: bir xil raqamli, ikkalasi ham ochiq
-- ---------------------------------------------------------------------
create or replace view lead_duplicates with (security_invoker = true) as
select a.company_id, a.id as lead_id, b.id as other_id, b.full_name as other_name,
       b.stage as other_stage, b.source as other_source, b.assigned_to as other_assigned_to,
       b.created_at as other_created_at
from leads a
join leads b on b.company_id = a.company_id and b.phone_key = a.phone_key and b.id <> a.id
where length(a.phone_key) = 9
  and a.merged_into is null and b.merged_into is null
  and not a.is_test and not b.is_test
  and a.stage in ('new', 'contacted', 'offer')
  and b.stage in ('new', 'contacted', 'offer');

grant select on lead_duplicates to authenticated;

-- ---------------------------------------------------------------------
-- Lidlarni birlashtirish. p_drop → p_keep. Faqat ochiq lidlar.
-- p_drop "Yo'qotildi: Dublikat" bo'lib, merged_into bilan qoladi (tarixda ko'rinadi).
-- ---------------------------------------------------------------------
create or replace function merge_leads(p_keep uuid, p_drop uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  k   leads;
  d   leads;
  me  uuid;
  rank_k int;
  rank_d int;
begin
  if p_keep = p_drop then raise exception 'Lidni o''zi bilan birlashtirib bo''lmaydi'; end if;
  select * into k from leads where id = p_keep for update;
  select * into d from leads where id = p_drop for update;
  if k.id is null or d.id is null or k.company_id <> d.company_id then
    raise exception 'Lid topilmadi';
  end if;
  me := current_member_id(k.company_id);
  if not has_perm(k.company_id, 'leads.edit')
     or not (has_perm(k.company_id, 'leads.view_all')
             or (k.assigned_to = me and d.assigned_to = me)) then
    raise exception 'Lidlarni birlashtirishga ruxsat yo''q' using errcode = 'insufficient_privilege';
  end if;
  if k.merged_into is not null or d.merged_into is not null then
    raise exception 'Lid allaqachon birlashtirilgan';
  end if;
  if k.stage not in ('new', 'contacted', 'offer') or d.stage not in ('new', 'contacted', 'offer') then
    raise exception 'Faqat ochiq lidlar birlashtiriladi (tasdiqlangan yoki yo''qotilgan emas)';
  end if;

  rank_k := array_position(array['new', 'contacted', 'offer']::lead_stage[], k.stage);
  rank_d := array_position(array['new', 'contacted', 'offer']::lead_stage[], d.stage);

  update leads set
    phone           = coalesce(k.phone, d.phone),
    interest        = case
                        when d.interest is null or d.interest = k.interest then k.interest
                        when k.interest is null then d.interest
                        else k.interest || E'\n' || d.interest end,
    budget          = coalesce(k.budget, d.budget),
    customer_id     = coalesce(k.customer_id, d.customer_id),
    assigned_to     = coalesce(k.assigned_to, d.assigned_to),
    next_contact_at = case when k.next_contact_at is null then d.next_contact_at
                           when d.next_contact_at is null then k.next_contact_at
                           else least(k.next_contact_at, d.next_contact_at) end,
    external_data   = coalesce(k.external_data, d.external_data),
    stage           = case when rank_d > rank_k then d.stage else k.stage end
  where id = k.id;

  -- Tarix va bog'liq buyurtmalar asosiy lidga ko'chadi
  update lead_events set lead_id = k.id where lead_id = d.id;
  update orders set lead_id = k.id where lead_id = d.id;

  insert into lead_events (company_id, lead_id, kind, body, author_id)
  values (k.company_id, k.id, 'merge',
          format('«%s» lidi qo''shildi (%s, %s)', d.full_name, d.source, to_char(d.created_at at time zone 'Asia/Tashkent', 'DD.MM.YYYY')),
          me);

  update leads set stage = 'lost', lost_reason = 'Dublikat', merged_into = k.id, merged_at = now()
  where id = d.id;

  return k.id;
end $$;

revoke execute on function merge_leads(uuid, uuid) from public, anon;
grant execute on function merge_leads(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------
-- Mijozlarni birlashtirish. p_drop → p_keep: buyurtma va lidlar ko'chadi.
-- ---------------------------------------------------------------------
create or replace function merge_customers(p_keep uuid, p_drop uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  k customers;
  d customers;
begin
  if p_keep = p_drop then raise exception 'Mijozni o''zi bilan birlashtirib bo''lmaydi'; end if;
  select * into k from customers where id = p_keep for update;
  select * into d from customers where id = p_drop for update;
  if k.id is null or d.id is null or k.company_id <> d.company_id then
    raise exception 'Mijoz topilmadi';
  end if;
  if not (has_perm(k.company_id, 'orders.view_all') and has_perm(k.company_id, 'orders.edit')) then
    raise exception 'Mijozlarni birlashtirishga ruxsat yo''q' using errcode = 'insufficient_privilege';
  end if;
  if k.merged_into is not null or d.merged_into is not null then
    raise exception 'Mijoz allaqachon birlashtirilgan';
  end if;

  update customers set
    address          = coalesce(k.address, d.address),
    telegram_chat_id = coalesce(k.telegram_chat_id, d.telegram_chat_id),
    notes            = case
                         when d.notes is null or d.notes = k.notes then k.notes
                         when k.notes is null then d.notes
                         else k.notes || E'\n' || d.notes end,
    is_test          = k.is_test and d.is_test
  where id = k.id;

  -- Avval eski kartani "birlashtirilgan" qilamiz — trigger yangi yozuvlarni ham yo'naltiradi
  update customers set merged_into = k.id, merged_at = now(),
         notes = coalesce(notes || E'\n', '') || format('Birlashtirildi: %s (%s)', k.full_name, k.phone)
  where id = d.id;

  update orders set customer_id = k.id where customer_id = d.id;
  update leads  set customer_id = k.id where customer_id = d.id;

  return k.id;
end $$;

revoke execute on function merge_customers(uuid, uuid) from public, anon;
grant execute on function merge_customers(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------
-- Mijozlar ro'yxati: jamlangan ko'rsatkichlar (RLS chaqiruvchiniki)
-- ---------------------------------------------------------------------
create or replace view customer_overview with (security_invoker = true) as
select
  c.id, c.company_id, c.full_name, c.phone, c.phone_key, c.address, c.is_test, c.created_at,
  coalesce(o.orders_count, 0)  as orders_count,
  coalesce(o.revenue, 0)       as revenue,
  o.paid,
  o.debt,
  o.last_order_at,
  coalesce(l.leads_count, 0)   as leads_count,
  l.open_leads,
  l.first_source,
  greatest(c.created_at, o.last_order_at, l.last_lead_at) as last_activity_at
from customers c
left join lateral (
  select count(*)                         as orders_count,
         sum(f.revenue)                   as revenue,
         sum(f.paid_by_customer)          as paid,
         sum(greatest(f.customer_debt, 0)) as debt,
         max(ord.created_at)              as last_order_at
  from orders ord join order_finance f on f.order_id = ord.id
  where ord.customer_id = c.id and ord.status not in ('draft', 'cancelled') and not ord.is_test
) o on true
left join lateral (
  select count(*)                                                           as leads_count,
         count(*) filter (where ld.stage in ('new', 'contacted', 'offer'))  as open_leads,
         (array_agg(ld.source order by ld.created_at))[1]                   as first_source,
         max(ld.created_at)                                                 as last_lead_at
  from leads ld
  where ld.customer_id = c.id and ld.merged_into is null
) l on true
where c.merged_into is null;

grant select on customer_overview to authenticated;
