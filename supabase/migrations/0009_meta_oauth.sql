-- =====================================================================
-- 0009: Facebook bilan kirish (OAuth) — tokenni qo'lda nusxalash shart emas
--   meta_connections: kompaniya egasining uzoq muddatli Facebook tokeni.
--   Faqat server (service_role) o'qiydi; brauzerga hech qachon chiqmaydi.
-- =====================================================================

create table meta_connections (
  company_id   uuid primary key references companies(id) on delete cascade,
  fb_user_id   text not null,
  fb_user_name text,
  user_token   text not null,
  connected_by uuid references members(id) on delete set null,
  created_at   timestamptz not null default now()
);
alter table meta_connections enable row level security;
revoke all on meta_connections from anon, authenticated;

-- Sahifada faqat bitta forma(lar)dan lid olish (bo'sh = hamma formalar)
alter table meta_pages add column if not exists form_ids text[];
grant select (form_ids) on meta_pages to authenticated;
