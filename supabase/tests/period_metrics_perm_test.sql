-- 0046: crm_period_metrics money.view'siz xodimda yiqilmaydi, kassa ma'lumotini ham bermaydi.
\set ON_ERROR_STOP 1
create or replace function _assert(cond boolean, msg text) returns void language plpgsql as $$
begin
  if cond is distinct from true then raise exception 'XATO: %', msg; end if;
  raise notice 'OK: %', msg;
end $$;
create or replace function as_user(u text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', u, false);
  execute 'set role authenticated';
end $$;
grant execute on function as_user(text), _assert(boolean, text) to authenticated;

insert into auth.users values ('00000000-0000-0000-0000-0000000008a1'), ('00000000-0000-0000-0000-0000000008a2') on conflict do nothing;
select as_user('00000000-0000-0000-0000-0000000008a1');
select create_company('Davr Mebel', 'D Boss', '+998900008a01') as cid \gset
reset role;
insert into members (company_id, user_id, full_name, role, permissions)
  values (:'cid', '00000000-0000-0000-0000-0000000008a2', 'Hisobotchi', 'sales', array['reports.view']);

select as_user('00000000-0000-0000-0000-0000000008a1');
select _assert((crm_period_metrics(:'cid', current_date - 30, current_date) -> 'cash') is not null, 'egasi: kassa ma''lumoti bor');
select as_user('00000000-0000-0000-0000-0000000008a2');
select _assert((crm_period_metrics(:'cid', current_date - 30, current_date) ->> 'leads') = '0', 'reports.view xodim: KPI ishlaydi (avval yiqilardi)');
select _assert((crm_period_metrics(:'cid', current_date - 30, current_date) -> 'cash') = 'null'::jsonb, 'reports.view xodim: kassa yashirin');
reset role;
