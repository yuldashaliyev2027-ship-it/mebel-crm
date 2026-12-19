-- =====================================================================
-- 0015: CRM buyurtma holati → ZAYD MARKET (mijoz saytda kuzatadi)
--   pg_net orqali asinxron; xato bo'lsa CRM ishiga ta'sir qilmaydi.
--   Sozlama (rpc_url, apikey, secret) brauzerga hech qachon chiqmaydi.
-- =====================================================================

create extension if not exists pg_net;

create table if not exists zm_sync (
  company_id   uuid primary key references companies(id) on delete cascade,
  rpc_url      text not null check (rpc_url like 'https://%'),
  apikey       text not null,
  secret       text not null,
  is_active    boolean not null default true,
  last_sent_at timestamptz
);
alter table zm_sync enable row level security;
revoke all on zm_sync from anon, authenticated;

create or replace function orders_sync_zm()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  cfg   zm_sync;
  v_ext text;
begin
  if new.status is not distinct from old.status or new.lead_id is null then
    return new;
  end if;
  select external_id into v_ext from leads where id = new.lead_id;
  if v_ext is null or v_ext !~ '^ZM-[0-9]+$' then
    return new;
  end if;
  select * into cfg from zm_sync where company_id = new.company_id and is_active;
  if not found then return new; end if;

  perform net.http_post(
    url     := cfg.rpc_url,
    body    := jsonb_build_object(
                 'p_secret', cfg.secret,
                 'p_order_number', substr(v_ext, 4)::bigint,
                 'p_status', new.status::text,
                 'p_note', 'Ibrat CRM: ' || new.number),
    headers := jsonb_build_object(
                 'Content-Type', 'application/json',
                 'apikey', cfg.apikey,
                 'Authorization', 'Bearer ' || cfg.apikey)
  );
  update zm_sync set last_sent_at = now() where company_id = new.company_id;
  return new;
exception when others then
  raise warning 'zm sync failed: %', sqlerrm;
  return new;
end $$;

revoke execute on function orders_sync_zm() from public, anon, authenticated;

drop trigger if exists orders_sync_zm on orders;
create trigger orders_sync_zm after update of status on orders
  for each row execute function orders_sync_zm();
