-- Lokal test muhiti uchun Supabase stub'lari (toza Postgres 16).
-- Faqat testlar uchun: production bazada HECH QACHON ishga tushirilmaydi.
\set ON_ERROR_STOP 1

do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if;
end $$;

grant usage on schema public to anon, authenticated, service_role;
grant all on schema public to authenticated, service_role;
alter default privileges in schema public grant all on tables to authenticated, service_role;
alter default privileges in schema public grant all on sequences to authenticated, service_role;
alter default privileges in schema public grant execute on functions to authenticated, service_role, anon;

create schema if not exists extensions;
create schema if not exists auth;
create table if not exists auth.users (id uuid primary key);
grant usage on schema auth to anon, authenticated, service_role;
grant select on auth.users to authenticated, service_role;

create or replace function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
grant execute on function auth.uid() to anon, authenticated, service_role;

create schema if not exists storage;
create table if not exists storage.buckets (
  id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]
);
create table if not exists storage.objects (
  id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner uuid
);
alter table storage.objects enable row level security;
create or replace function storage.foldername(name text) returns text[] language sql immutable as $$
  select (string_to_array(name, '/'))[1:greatest(array_length(string_to_array(name, '/'), 1) - 1, 0)]
$$;
grant usage on schema storage to anon, authenticated, service_role;
grant all on storage.objects, storage.buckets to authenticated, service_role;

-- pg_net o'rniga: so'rovlarni jadvalga yozadi, tarmoqqa chiqmaydi
create schema if not exists net;
create table if not exists net.http_log (id bigserial primary key, url text, body jsonb, at timestamptz default now());
create or replace function net.http_post(url text, body jsonb default '{}'::jsonb, params jsonb default '{}'::jsonb,
                                         headers jsonb default '{}'::jsonb, timeout_milliseconds int default 5000)
returns bigint language sql as $$
  insert into net.http_log (url, body) values (url, body) returning id
$$;
grant usage on schema net to anon, authenticated, service_role;
grant all on net.http_log to authenticated, service_role;
grant usage on sequence net.http_log_id_seq to authenticated, service_role;
