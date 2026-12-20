-- =====================================================================
-- 0023: IBRAT BUSINESS OS — 3-bosqich: moliya
--   * Hisoblar: kassa (naqd), karta, bank — boshlang'ich qoldiq va joriy qoldiq
--   * Har bir to'lov hisobga bog'lanadi (usul bo'yicha avtomatik, qo'lda tanlash mumkin)
--   * Xarajat kategoriyalari (reklama, ijara, maosh, ...) va oylik budjet
--   * Hisoblar o'rtasida o'tkazma (kassadan bankka) — bekor qilinadi, o'chirilmaydi
--   * account_balances, cash_flow, profit_loss, budget_vs_actual, factory_payables
--   * Hammasi jurnalga yoziladi (log_activity)
-- Mavjud to'lovlar o'zgarmaydi: faqat hisob va kategoriya ustunlari to'ldiriladi.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Hisoblar
-- ---------------------------------------------------------------------
create table if not exists money_accounts (
  id               uuid primary key default gen_random_uuid(),
  company_id       uuid not null references companies(id) on delete cascade,
  name             text not null check (length(trim(name)) >= 2),
  kind             text not null check (kind in ('cash', 'card', 'bank')),
  opening_balance  bigint not null default 0,
  is_active        boolean not null default true,
  sort             integer not null default 0,
  created_at       timestamptz not null default now(),
  unique (company_id, name)
);
alter table money_accounts enable row level security;
create policy "hisoblar: ko'rish" on money_accounts for select to authenticated
  using (has_perm(company_id, 'money.view'));
create policy "hisoblar: qo'shish" on money_accounts for insert to authenticated
  with check (has_perm(company_id, 'money.edit') and has_perm(company_id, 'costs.view'));
create policy "hisoblar: tahrirlash" on money_accounts for update to authenticated
  using (has_perm(company_id, 'money.edit') and has_perm(company_id, 'costs.view'))
  with check (has_perm(company_id, 'money.edit') and has_perm(company_id, 'costs.view'));

-- ---------------------------------------------------------------------
-- Xarajat kategoriyalari
-- ---------------------------------------------------------------------
create table if not exists expense_categories (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null references companies(id) on delete cascade,
  name        text not null check (length(trim(name)) >= 2),
  is_active   boolean not null default true,
  sort        integer not null default 0,
  created_at  timestamptz not null default now(),
  unique (company_id, name)
);
alter table expense_categories enable row level security;
create policy "kategoriyalar: ko'rish" on expense_categories for select to authenticated
  using (is_member(company_id));
create policy "kategoriyalar: qo'shish" on expense_categories for insert to authenticated
  with check (has_perm(company_id, 'money.edit') and has_perm(company_id, 'costs.view'));
create policy "kategoriyalar: tahrirlash" on expense_categories for update to authenticated
  using (has_perm(company_id, 'money.edit') and has_perm(company_id, 'costs.view'))
  with check (has_perm(company_id, 'money.edit') and has_perm(company_id, 'costs.view'));

-- Standart hisob va kategoriyalar (yangi kompaniyaga ham)
create or replace function _seed_finance(p_company uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  insert into money_accounts (company_id, name, kind, sort) values
    (p_company, 'Asosiy kassa', 'cash', 1),
    (p_company, 'Karta', 'card', 2),
    (p_company, 'Bank hisob raqami', 'bank', 3)
  on conflict (company_id, name) do nothing;
  insert into expense_categories (company_id, name, sort)
  select p_company, x.name, x.sort
  from (values ('Reklama', 1), ('Ijara', 2), ('Maosh', 3), ('Transport', 4), ('Kommunal', 5),
               ('Soliq', 6), ('Bank xizmati', 7), ('Ofis va xo''jalik', 8), ('Boshqa', 99)) x(name, sort)
  on conflict (company_id, name) do nothing;
end $$;
revoke execute on function _seed_finance(uuid) from public, anon, authenticated;

create or replace function companies_seed_finance()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform _seed_finance(new.id);
  return null;
end $$;
drop trigger if exists companies_seed_finance on companies;
create trigger companies_seed_finance after insert on companies
  for each row execute function companies_seed_finance();

do $$
declare c record;
begin
  for c in select id from companies loop perform _seed_finance(c.id); end loop;
end $$;

-- ---------------------------------------------------------------------
-- To'lovlar: hisob va kategoriya
-- ---------------------------------------------------------------------
alter table payments
  add column if not exists account_id  uuid references money_accounts(id) on delete restrict,
  add column if not exists category_id uuid references expense_categories(id) on delete restrict;
create index if not exists payments_account_idx on payments (account_id, paid_at);
create index if not exists payments_category_idx on payments (category_id, paid_at);

-- Usulga mos birinchi faol hisob (yo'q bo'lsa — yaratiladi)
create or replace function _default_account(p_company uuid, p_method payment_method)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  k  text := case p_method when 'cash' then 'cash' when 'card' then 'card' else 'bank' end;
  id uuid;
begin
  select a.id into id from money_accounts a
  where a.company_id = p_company and a.kind = k and a.is_active
  order by a.sort, a.created_at limit 1;
  if id is null then
    insert into money_accounts (company_id, name, kind, sort)
    values (p_company,
            case k when 'cash' then 'Asosiy kassa' when 'card' then 'Karta' else 'Bank hisob raqami' end
              || case when exists (select 1 from money_accounts where company_id = p_company
                                     and name = case k when 'cash' then 'Asosiy kassa' when 'card' then 'Karta' else 'Bank hisob raqami' end)
                      then ' (yangi)' else '' end,
            k, 9)
    returning money_accounts.id into id;
  end if;
  return id;
end $$;
revoke execute on function _default_account(uuid, payment_method) from public, anon, authenticated;

-- Xarajat (buyurtmasiz chiqim) — kategoriyasiz bo'lmaydi
create or replace function _is_opex(p_direction payment_direction, p_kind payment_kind, p_order uuid)
returns boolean language sql immutable as $$
  select p_direction = 'out' and (p_kind = 'other' or (p_kind = 'delivery' and p_order is null))
$$;

create or replace function payments_set_account()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  a money_accounts;
begin
  if new.account_id is null then
    new.account_id := _default_account(new.company_id, new.method);
  end if;
  select * into a from money_accounts where id = new.account_id;
  if a.id is null or a.company_id <> new.company_id then
    raise exception 'Hisob topilmadi';
  end if;
  if not a.is_active then
    raise exception 'Bu hisob yopilgan: %', a.name;
  end if;

  if _is_opex(new.direction, new.kind, new.order_id) then
    if new.category_id is null then
      select id into new.category_id from expense_categories
      where company_id = new.company_id
        and name = case when new.kind = 'delivery' then 'Transport' else 'Boshqa' end;
    elsif not exists (select 1 from expense_categories where id = new.category_id and company_id = new.company_id) then
      raise exception 'Xarajat kategoriyasi topilmadi';
    end if;
  else
    new.category_id := null;   -- kategoriya faqat xarajatga
  end if;
  return new;
end $$;
drop trigger if exists payments_set_account on payments;
create trigger payments_set_account before insert on payments
  for each row execute function payments_set_account();

-- Mavjud to'lovlarni bog'lash (usul bo'yicha; xarajatni izohdan taxminlash)
update payments p set account_id = _default_account(p.company_id, p.method) where p.account_id is null;
update payments p set category_id = (
  select c.id from expense_categories c
  where c.company_id = p.company_id and c.name = case
    when p.kind = 'delivery' then 'Transport'
    when p.note ~* '(reklama|target|instagram|telegram|tiktok|youtube|smm|facebook)' then 'Reklama'
    when p.note ~* 'ijara|arenda' then 'Ijara'
    when p.note ~* 'maosh|oylik|zarplat|bonus' then 'Maosh'
    when p.note ~* 'benzin|yoqilg|taksi|transport|dostavka|yuk' then 'Transport'
    when p.note ~* 'soliq|nalog' then 'Soliq'
    when p.note ~* 'svet|gaz|suv|internet|kommunal' then 'Kommunal'
    else 'Boshqa' end)
where p.category_id is null and _is_opex(p.direction, p.kind, p.order_id);

-- ---------------------------------------------------------------------
-- Hisoblar o'rtasida o'tkazma (kassadagi naqdni bankka topshirish va h.k.)
-- ---------------------------------------------------------------------
create table if not exists account_transfers (
  id              uuid primary key default gen_random_uuid(),
  company_id      uuid not null references companies(id) on delete cascade,
  from_account    uuid not null references money_accounts(id) on delete restrict,
  to_account      uuid not null references money_accounts(id) on delete restrict,
  amount          bigint not null check (amount > 0),
  transferred_at  timestamptz not null default now(),
  note            text,
  created_by      uuid references members(id) on delete set null,
  created_at      timestamptz not null default now(),
  voided_at       timestamptz,
  voided_by       uuid references members(id) on delete set null,
  void_reason     text,
  check (from_account <> to_account)
);
create index if not exists account_transfers_company_idx on account_transfers (company_id, transferred_at desc);
alter table account_transfers enable row level security;
create policy "o'tkazmalar: ko'rish" on account_transfers for select to authenticated
  using (has_perm(company_id, 'money.view') and has_perm(company_id, 'costs.view'));
create policy "o'tkazmalar: kiritish" on account_transfers for insert to authenticated
  with check (has_perm(company_id, 'money.edit') and has_perm(company_id, 'costs.view') and voided_at is null);

create or replace function account_transfers_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from money_accounts where id = new.from_account and company_id = new.company_id and is_active)
     or not exists (select 1 from money_accounts where id = new.to_account and company_id = new.company_id and is_active) then
    raise exception 'Hisob topilmadi yoki yopilgan';
  end if;
  new.created_by := coalesce(new.created_by, current_member_id(new.company_id));
  return new;
end $$;
drop trigger if exists account_transfers_guard on account_transfers;
create trigger account_transfers_guard before insert on account_transfers
  for each row execute function account_transfers_guard();

create or replace function void_transfer(p_transfer uuid, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
declare t account_transfers;
begin
  select * into t from account_transfers where id = p_transfer for update;
  if not found then raise exception 'O''tkazma topilmadi'; end if;
  if not (has_perm(t.company_id, 'money.edit') and has_perm(t.company_id, 'costs.view')) then
    raise exception 'Ruxsat yo''q' using errcode = 'insufficient_privilege';
  end if;
  if t.voided_at is not null then raise exception 'Allaqachon bekor qilingan'; end if;
  if length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'Sababini yozing'; end if;
  update account_transfers set voided_at = now(), voided_by = current_member_id(t.company_id), void_reason = trim(p_reason)
  where id = p_transfer;
end $$;
revoke execute on function void_transfer(uuid, text) from public, anon;
grant execute on function void_transfer(uuid, text) to authenticated;

-- ---------------------------------------------------------------------
-- Oylik budjet (kategoriya bo'yicha)
-- ---------------------------------------------------------------------
create table if not exists budgets (
  company_id   uuid not null references companies(id) on delete cascade,
  month        date not null check (month = date_trunc('month', month)::date),
  category_id  uuid not null references expense_categories(id) on delete cascade,
  amount       bigint not null check (amount >= 0),
  updated_at   timestamptz not null default now(),
  primary key (company_id, month, category_id)
);
alter table budgets enable row level security;
create policy "budjet: ko'rish" on budgets for select to authenticated
  using (has_perm(company_id, 'costs.view'));
create policy "budjet: yozish" on budgets for all to authenticated
  using (has_perm(company_id, 'money.edit') and has_perm(company_id, 'costs.view'))
  with check (has_perm(company_id, 'money.edit') and has_perm(company_id, 'costs.view'));
drop trigger if exists budgets_touch on budgets;
create trigger budgets_touch before update on budgets for each row execute function touch_updated_at();

-- ---------------------------------------------------------------------
-- Jurnal
-- ---------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['money_accounts', 'expense_categories', 'account_transfers', 'budgets'] loop
    execute format('drop trigger if exists %I_log on %I', t, t);
    execute format('create trigger %I_log after insert or update or delete on %I
                      for each row execute function log_activity()', t, t);
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- Hisobot funksiyalari (barchasi: money.view + costs.view)
-- Sana — Toshkent kalendar kuni.
-- ---------------------------------------------------------------------
create or replace function _fin_guard(p_company uuid)
returns void language plpgsql stable security definer set search_path = public as $$
begin
  if not (has_perm(p_company, 'money.view') and has_perm(p_company, 'costs.view')) then
    raise exception 'Moliyaviy hisobotga ruxsat yo''q' using errcode = 'insufficient_privilege';
  end if;
end $$;
revoke execute on function _fin_guard(uuid) from public, anon, authenticated;

-- Pul harakati (imzoli): kirim +, qaytarish va chiqim −
create or replace function _pay_signed(p_direction payment_direction, p_kind payment_kind, p_amount bigint)
returns bigint language sql immutable as $$
  select case when p_direction = 'out' or p_kind = 'refund' then -p_amount else p_amount end
$$;

-- Hisoblar qoldig'i (p_at kunining oxirigacha; null — hozir)
create or replace function account_balances(p_company uuid, p_at date default null)
returns table (account_id uuid, name text, kind text, is_active boolean, opening bigint,
               inflow bigint, outflow bigint, transfers_net bigint, balance bigint)
language plpgsql stable security definer set search_path = public as $$
declare
  lim timestamptz := case when p_at is null then 'infinity'::timestamptz
                          else ((p_at + 1)::text || ' 00:00:00+05')::timestamptz end;
begin
  perform _fin_guard(p_company);
  return query
  select a.id, a.name, a.kind, a.is_active, a.opening_balance,
         coalesce(pm.inn, 0)::bigint, coalesce(pm.outt, 0)::bigint, coalesce(tr.net, 0)::bigint,
         (a.opening_balance + coalesce(pm.inn, 0) - coalesce(pm.outt, 0) + coalesce(tr.net, 0))::bigint
  from money_accounts a
  left join lateral (
    select sum(p.amount) filter (where _pay_signed(p.direction, p.kind, p.amount) > 0) inn,
           sum(p.amount) filter (where _pay_signed(p.direction, p.kind, p.amount) < 0) outt
    from payments p where p.account_id = a.id and p.voided_at is null and p.paid_at < lim) pm on true
  left join lateral (
    select sum(case when t.to_account = a.id then t.amount else -t.amount end) net
    from account_transfers t
    where (t.to_account = a.id or t.from_account = a.id) and t.voided_at is null and t.transferred_at < lim) tr on true
  where a.company_id = p_company
  order by a.sort, a.created_at;
end $$;

-- Cash Flow: oylar kesimida (to'g'ridan-to'g'ri usul)
create or replace function cash_flow(p_company uuid, p_from date, p_to date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  t_from timestamptz := (p_from::text || ' 00:00:00+05')::timestamptz;
  t_to   timestamptz := ((p_to + 1)::text || ' 00:00:00+05')::timestamptz;
  opening bigint;
  months  jsonb;
begin
  perform _fin_guard(p_company);
  if p_to < p_from then raise exception 'Sana oralig''i noto''g''ri'; end if;

  select coalesce(sum(b.balance), 0) into opening from account_balances(p_company, p_from - 1) b;

  select coalesce(jsonb_agg(x order by x.month), '[]') into months from (
    select to_char(date_trunc('month', p.paid_at at time zone 'Asia/Tashkent'), 'YYYY-MM') as month,
           coalesce(sum(p.amount) filter (where p.direction = 'in' and p.kind in ('advance', 'balance')), 0) as customers_in,
           coalesce(sum(p.amount) filter (where p.direction = 'in' and p.kind = 'other'), 0)                 as other_in,
           coalesce(sum(p.amount) filter (where p.kind = 'refund'), 0)                                       as refunds,
           coalesce(sum(p.amount) filter (where p.direction = 'out' and p.kind = 'factory'), 0)              as factory_out,
           coalesce(sum(p.amount) filter (where p.direction = 'out' and p.kind = 'delivery' and p.order_id is not null), 0) as delivery_out,
           coalesce(sum(p.amount) filter (where _is_opex(p.direction, p.kind, p.order_id)), 0)               as opex_out,
           coalesce(sum(_pay_signed(p.direction, p.kind, p.amount)), 0)                                     as net
    from payments p
    where p.company_id = p_company and p.voided_at is null and p.paid_at >= t_from and p.paid_at < t_to
    group by 1) x;

  return jsonb_build_object(
    'from', p_from, 'to', p_to,
    'opening', opening,
    'months', months,
    'opex_by_category', coalesce((
      select jsonb_agg(y order by y.amount desc) from (
        select coalesce(c.name, 'Boshqa') as category, sum(p.amount) as amount
        from payments p left join expense_categories c on c.id = p.category_id
        where p.company_id = p_company and p.voided_at is null and p.paid_at >= t_from and p.paid_at < t_to
          and _is_opex(p.direction, p.kind, p.order_id)
        group by 1) y), '[]'),
    'net', coalesce((select sum((m ->> 'net')::bigint) from jsonb_array_elements(months) m), 0),
    'closing', opening + coalesce((select sum((m ->> 'net')::bigint) from jsonb_array_elements(months) m), 0)
  );
end $$;

-- P&L: daromad topshirilganda tan olinadi. Tannarx to'liq bo'lmasa foyda ko'rsatilmaydi.
create or replace function profit_loss(p_company uuid, p_from date, p_to date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  t_from timestamptz := (p_from::text || ' 00:00:00+05')::timestamptz;
  t_to   timestamptz := ((p_to + 1)::text || ' 00:00:00+05')::timestamptz;
  r record;
  opex bigint;
  gross bigint;
begin
  perform _fin_guard(p_company);
  if p_to < p_from then raise exception 'Sana oralig''i noto''g''ri'; end if;

  select count(*) as orders,
         coalesce(sum(f.revenue), 0) as revenue,
         coalesce(sum(f.cost_total), 0) as cogs,
         coalesce(sum(f.delivery_cost), 0) as delivery,
         count(*) filter (where f.cost_total is null) as missing,
         coalesce(jsonb_agg(jsonb_build_object('order_id', f.order_id, 'number', f.number))
                    filter (where f.cost_total is null), '[]') as missing_orders
    into r
  from order_finance f
  where f.company_id = p_company and not f.is_test and f.recognized
    and f.delivered_at >= t_from and f.delivered_at < t_to;

  select coalesce(sum(p.amount), 0) into opex
  from payments p
  where p.company_id = p_company and p.voided_at is null and p.paid_at >= t_from and p.paid_at < t_to
    and _is_opex(p.direction, p.kind, p.order_id);

  gross := case when r.missing = 0 then r.revenue - r.cogs - r.delivery end;

  return jsonb_build_object(
    'from', p_from, 'to', p_to,
    'orders', r.orders,
    'revenue', r.revenue,
    'cogs', case when r.missing = 0 then r.cogs end,
    'cogs_known', r.cogs,
    'delivery', r.delivery,
    'gross_profit', gross,
    'gross_margin', case when gross is not null and r.revenue > 0 then round(gross * 100.0 / r.revenue, 1) end,
    'opex', opex,
    'opex_by_category', coalesce((
      select jsonb_agg(y order by y.amount desc) from (
        select coalesce(c.name, 'Boshqa') as category, sum(p.amount) as amount
        from payments p left join expense_categories c on c.id = p.category_id
        where p.company_id = p_company and p.voided_at is null and p.paid_at >= t_from and p.paid_at < t_to
          and _is_opex(p.direction, p.kind, p.order_id)
        group by 1) y), '[]'),
    'net_profit', case when gross is not null then gross - opex end,
    'missing_cost', r.missing,
    'missing_orders', r.missing_orders
  );
end $$;

-- Budjet va haqiqiy xarajat (oy bo'yicha)
create or replace function budget_vs_actual(p_company uuid, p_month date)
returns table (category_id uuid, category text, budget bigint, actual bigint, remaining bigint)
language plpgsql stable security definer set search_path = public as $$
declare
  m      date := date_trunc('month', p_month)::date;
  t_from timestamptz := (m::text || ' 00:00:00+05')::timestamptz;
  t_to   timestamptz := ((m + interval '1 month')::date::text || ' 00:00:00+05')::timestamptz;
begin
  perform _fin_guard(p_company);
  return query
  select c.id, c.name, b.amount,
         coalesce(a.total, 0)::bigint,
         (b.amount - coalesce(a.total, 0))::bigint
  from expense_categories c
  left join budgets b on b.category_id = c.id and b.month = m
  left join lateral (
    select sum(p.amount) total from payments p
    where p.category_id = c.id and p.voided_at is null and p.paid_at >= t_from and p.paid_at < t_to) a on true
  where c.company_id = p_company and (c.is_active or b.amount is not null or a.total is not null)
  order by c.sort, c.name;
end $$;

-- Kreditor: zavodlar oldidagi qarz (tayyor bo'lganlar) va kelgusi majburiyat (ishlab chiqarishda)
create or replace function factory_payables(p_company uuid)
returns table (factory_id uuid, factory text, orders bigint, payable_now bigint, upcoming bigint,
               paid bigint, missing_cost bigint, oldest_due date)
language plpgsql stable security definer set search_path = public as $$
begin
  perform _fin_guard(p_company);
  return query
  select fa.id, fa.name,
         count(*)::bigint,
         coalesce(sum(greatest(f.factory_debt, 0)) filter (where o.status in
           ('quality_check', 'ready', 'delivering', 'installing', 'delivered', 'closed')), 0)::bigint,
         coalesce(sum(greatest(f.factory_debt, 0)) filter (where o.status in
           ('advance_paid', 'confirmed', 'sent_to_factory', 'in_production')), 0)::bigint,
         coalesce(sum(f.paid_to_factory), 0)::bigint,
         count(*) filter (where f.cost_total is null)::bigint,
         min(o.factory_due) filter (where coalesce(f.factory_debt, 1) > 0)
  from orders o
  join factories fa on fa.id = o.factory_id
  join order_finance f on f.order_id = o.id
  where o.company_id = p_company and not o.is_test and o.status not in ('draft', 'cancelled')
  group by fa.id, fa.name
  having coalesce(sum(greatest(f.factory_debt, 0)), 0) > 0 or count(*) filter (where f.cost_total is null) > 0
  order by 4 desc, 5 desc;
end $$;

do $$
declare f text;
begin
  foreach f in array array[
    'account_balances(uuid, date)', 'cash_flow(uuid, date, date)', 'profit_loss(uuid, date, date)',
    'budget_vs_actual(uuid, date)', 'factory_payables(uuid)'
  ] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
grant execute on function _is_opex(payment_direction, payment_kind, uuid) to authenticated;
grant execute on function _pay_signed(payment_direction, payment_kind, bigint) to authenticated;
