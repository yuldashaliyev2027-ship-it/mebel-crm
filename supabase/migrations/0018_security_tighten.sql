-- 0018: xavfsizlik — yangi funksiyalar avtomatik ochilmasin, boshqaruvchi o'z ruxsatini oshira olmasin
-- (production bazaga 2026-12-20 da "0017_security_tighten" nomi bilan qo'llangan;
--  repoda 0017 raqami 0017_finance_integrity bilan band, shuning uchun 0018)
alter default privileges for role postgres revoke execute on functions from public;
alter default privileges for role postgres in schema public revoke execute on functions from anon, authenticated;

create or replace function members_guard_escalation()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  my_perms text[];
  added    text[];
begin
  if current_user <> 'authenticated' then
    return new;
  end if;
  if is_owner(new.company_id) then
    return new;
  end if;

  select permissions into my_perms
  from members
  where company_id = new.company_id and user_id = auth.uid() and is_active;

  if tg_op = 'UPDATE' then
    if new.company_id is distinct from old.company_id
       or new.user_id is distinct from old.user_id then
      raise exception 'Xodimni boshqa kompaniya yoki akkauntga o''tkazib bo''lmaydi';
    end if;
    if old.user_id = auth.uid()
       and (new.permissions is distinct from old.permissions
            or new.role is distinct from old.role
            or new.is_active is distinct from old.is_active) then
      raise exception 'O''z lavozim va ruxsatlaringizni faqat egasi o''zgartira oladi';
    end if;
    select coalesce(array_agg(p), '{}') into added
    from unnest(new.permissions) p
    where not (p = any(coalesce(old.permissions, '{}')));
  else
    added := coalesce(new.permissions, '{}');
  end if;

  if exists (select 1 from unnest(added) p where not (p = any(coalesce(my_perms, '{}')))) then
    raise exception 'O''zingizda yo''q ruxsatni boshqaga bera olmaysiz';
  end if;

  return new;
end $$;

revoke execute on function members_guard_escalation() from public, anon, authenticated;

drop trigger if exists members_guard_escalation on members;
create trigger members_guard_escalation
  before insert or update on members
  for each row execute function members_guard_escalation();
