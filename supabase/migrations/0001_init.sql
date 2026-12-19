-- =====================================================================
-- Mebel CRM — 0001: asos sxemasi
-- Kompaniyalar, xodimlar, ruxsatlar, lidlar, mijozlar, zavodlar,
-- mahsulotlar, buyurtmalar, ishlab chiqarish bosqichlari, to'lovlar,
-- yetkazish va harakatlar jurnali.
--
-- Qoidalar:
--   * Har jadvalda company_id bor; RLS kompaniyalarni bir-biridan ajratadi.
--   * Pul so'mda, butun son (bigint).
--   * Tannarx alohida jadvallarda (order_item_costs, factory_payments ko'rinishi)
--     turadi: "costs.view" ruxsati bo'lmagan xodim uni umuman ko'rmaydi.
--   * activity_log faqat yoziladi: tahrirlab ham, o'chirib ham bo'lmaydi.
-- =====================================================================

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------
-- Turlar
-- ---------------------------------------------------------------------
create type member_role as enum ('owner', 'sales', 'coordinator', 'cashier', 'driver');
create type lead_source as enum ('instagram', 'telegram', 'tiktok', 'youtube', 'phone', 'referral', 'other');
create type lead_stage as enum ('new', 'contacted', 'offer', 'won', 'lost');
create type order_status as enum (
  'draft',            -- qoralama
  'confirmed',        -- narx kelishildi
  'sent_to_factory',  -- zavodga yuborildi
  'in_production',    -- ishlab chiqarishda
  'ready',            -- tayyor
  'delivering',       -- yo'lda
  'delivered',        -- topshirildi
  'closed',           -- qoldiq olindi, yopildi
  'cancelled'         -- bekor qilindi
);
create type production_stage as enum ('measure', 'design', 'cutting', 'assembly', 'finishing', 'ready');
create type payment_direction as enum ('in', 'out');      -- in: mijozdan, out: zavodga / xarajat
create type payment_kind as enum ('advance', 'balance', 'factory', 'delivery', 'refund', 'other');
create type payment_method as enum ('cash', 'card', 'transfer');
create type delivery_status as enum ('planned', 'on_the_way', 'delivered', 'failed');

-- ---------------------------------------------------------------------
-- Ruxsatlar ro'yxati (UI ham shundan foydalanadi)
-- ---------------------------------------------------------------------
create table permissions (
  key   text primary key,
  label text not null,
  grp   text not null
);

insert into permissions (key, label, grp) values
  ('leads.view_all',     'Barcha lidlarni ko''rish',            'Lidlar'),
  ('leads.edit',         'Lid yaratish va tahrirlash',          'Lidlar'),
  ('orders.view_all',    'Barcha buyurtmalarni ko''rish',       'Buyurtmalar'),
  ('orders.edit',        'Buyurtma yaratish va tahrirlash',     'Buyurtmalar'),
  ('production.edit',    'Ishlab chiqarish bosqichini yangilash','Buyurtmalar'),
  ('costs.view',         'Tannarx, zavod narxi va foydani ko''rish', 'Pul'),
  ('money.view',         'Kassa va to''lovlarni ko''rish',      'Pul'),
  ('money.edit',         'To''lov kiritish',                    'Pul'),
  ('factories.view',     'Zavodlarni ko''rish',                 'Zavodlar'),
  ('factories.edit',     'Zavod va mahsulotlarni tahrirlash',   'Zavodlar'),
  ('deliveries.view_all','Barcha yetkazishlarni ko''rish',      'Yetkazish'),
  ('deliveries.edit',    'Yetkazishni rejalash',                'Yetkazish'),
  ('team.manage',        'Xodimlar va ruxsatlarni boshqarish',  'Jamoa'),
  ('log.view',           'Harakatlar jurnalini ko''rish',       'Jamoa');

-- ---------------------------------------------------------------------
-- Kompaniya va xodimlar
-- ---------------------------------------------------------------------
create table companies (
  id             uuid primary key default gen_random_uuid(),
  name           text not null check (length(trim(name)) between 2 and 120),
  phone          text,
  plan           text not null default 'trial',
  trial_ends_at  timestamptz not null default now() + interval '14 days',
  order_prefix   text not null default 'MB',
  order_counter  integer not null default 0,
  created_at     timestamptz not null default now()
);

create table members (
  id           uuid primary key default gen_random_uuid(),
  company_id   uuid not null references companies(id) on delete cascade,
  user_id      uuid not null references auth.users(id) on delete cascade,
  full_name    text not null,
  phone        text,
  role         member_role not null,
  permissions  text[] not null default '{}',
  is_active    boolean not null default true,
  created_at   timestamptz not null default now(),
  unique (company_id, user_id)
);
create index on members (user_id);

-- Joriy foydalanuvchining shu kompaniyadagi xodim yozuvi
create or replace function current_member_id(cid uuid)
returns uuid language sql stable security definer set search_path = public as $$
  select id from members
  where company_id = cid and user_id = auth.uid() and is_active
$$;

create or replace function is_member(cid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from members
    where company_id = cid and user_id = auth.uid() and is_active
  )
$$;

-- Egasi hamma ruxsatga ega; qolganlar faqat berilganiga
create or replace function has_perm(cid uuid, perm text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from members
    where company_id = cid and user_id = auth.uid() and is_active
      and (role = 'owner' or perm = any(permissions))
  )
$$;

create or replace function is_owner(cid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from members
    where company_id = cid and user_id = auth.uid() and is_active and role = 'owner'
  )
$$;

-- Ruxsat nomlari faqat ro'yxatdagilardan bo'lsin
create or replace function members_check_permissions()
returns trigger language plpgsql as $$
begin
  if exists (
    select 1 from unnest(new.permissions) p
    where p not in (select key from permissions)
  ) then
    raise exception 'Noma''lum ruxsat: %', new.permissions;
  end if;
  return new;
end $$;
create trigger members_check_permissions
  before insert or update of permissions on members
  for each row execute function members_check_permissions();

-- Oxirgi egasini o'chirib yoki rolini tushirib bo'lmaydi
create or replace function members_keep_owner()
returns trigger language plpgsql as $$
begin
  if old.role = 'owner' and old.is_active
     and (tg_op = 'DELETE' or new.role <> 'owner' or not new.is_active)
     and not exists (
       select 1 from members
       where company_id = old.company_id and role = 'owner' and is_active and id <> old.id
     ) then
    raise exception 'Kompaniyada kamida bitta faol egasi qolishi kerak';
  end if;
  return coalesce(new, old);
end $$;
create trigger members_keep_owner
  before update or delete on members
  for each row execute function members_keep_owner();

-- Kompaniya ochish: kompaniya + egasi bitta tranzaksiyada
create or replace function create_company(p_name text, p_full_name text, p_phone text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare cid uuid;
begin
  if auth.uid() is null then
    raise exception 'Avval tizimga kiring';
  end if;
  insert into companies (name, phone) values (p_name, p_phone) returning id into cid;
  insert into members (company_id, user_id, full_name, phone, role)
  values (cid, auth.uid(), p_full_name, p_phone, 'owner');
  return cid;
end $$;

-- Buyurtma raqami: MB-2026-0001
create or replace function next_order_number(cid uuid)
returns text language plpgsql security definer set search_path = public as $$
declare n integer; pfx text;
begin
  update companies set order_counter = order_counter + 1
  where id = cid returning order_counter, order_prefix into n, pfx;
  return pfx || '-' || to_char(now(), 'YYYY') || '-' || lpad(n::text, 4, '0');
end $$;
revoke execute on function next_order_number(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- Lidlar va mijozlar
-- ---------------------------------------------------------------------
create table customers (
  id                uuid primary key default gen_random_uuid(),
  company_id        uuid not null references companies(id) on delete cascade,
  full_name         text not null,
  phone             text not null,
  telegram_chat_id  bigint,
  address           text,
  notes             text,
  created_at        timestamptz not null default now()
);
create index on customers (company_id, phone);

create table leads (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null references companies(id) on delete cascade,
  full_name     text not null,
  phone         text,
  source        lead_source not null default 'other',
  stage         lead_stage not null default 'new',
  interest      text,                  -- nima so'radi: "oshxona mebeli 3 m"
  budget        bigint,
  assigned_to   uuid references members(id) on delete set null,
  customer_id   uuid references customers(id) on delete set null,
  lost_reason   text,
  next_contact_at timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  check (stage <> 'lost' or lost_reason is not null)
);
create index on leads (company_id, stage);
create index on leads (assigned_to);

-- ---------------------------------------------------------------------
-- Zavodlar va mahsulotlar
-- ---------------------------------------------------------------------
create table factories (
  id              uuid primary key default gen_random_uuid(),
  company_id      uuid not null references companies(id) on delete cascade,
  name            text not null,
  contact_person  text,
  phone           text,
  city            text,
  avg_days        integer check (avg_days between 1 and 365),
  rating          smallint check (rating between 1 and 5),
  portal_token    text not null default encode(extensions.gen_random_bytes(18), 'hex'),
  notes           text,
  created_at      timestamptz not null default now()
);

create table products (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null references companies(id) on delete cascade,
  factory_id  uuid references factories(id) on delete set null,
  name        text not null,
  category    text not null,           -- yotoqxona, oshxona, yumshoq, shkaf, ofis...
  base_price  bigint not null default 0 check (base_price >= 0),
  photos      text[] not null default '{}',
  is_active   boolean not null default true,
  created_at  timestamptz not null default now()
);

-- Zavod narxi alohida: costs.view bo'lmasa ko'rinmaydi
create table product_costs (
  product_id  uuid primary key references products(id) on delete cascade,
  company_id  uuid not null references companies(id) on delete cascade,
  cost_price  bigint not null check (cost_price >= 0)
);

-- ---------------------------------------------------------------------
-- Buyurtmalar
-- ---------------------------------------------------------------------
create table orders (
  id                uuid primary key default gen_random_uuid(),
  company_id        uuid not null references companies(id) on delete cascade,
  number            text not null default '',
  customer_id       uuid not null references customers(id),
  lead_id           uuid references leads(id) on delete set null,
  factory_id        uuid references factories(id),
  manager_id        uuid references members(id) on delete set null,
  status            order_status not null default 'draft',
  sale_total        bigint not null default 0 check (sale_total >= 0),
  discount          bigint not null default 0 check (discount >= 0),
  deadline          date,                -- mijozga va'da qilingan sana
  delivery_address  text,
  notes             text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (company_id, number)
);
create index on orders (company_id, status);
create index on orders (manager_id);

create or replace function orders_set_number()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.number is null or new.number = '' then
    new.number := next_order_number(new.company_id);
  end if;
  return new;
end $$;
create trigger orders_set_number
  before insert on orders
  for each row execute function orders_set_number();

create table order_items (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null references companies(id) on delete cascade,
  order_id    uuid not null references orders(id) on delete cascade,
  product_id  uuid references products(id) on delete set null,
  title       text not null,
  width_mm    integer check (width_mm > 0),
  height_mm   integer check (height_mm > 0),
  depth_mm    integer check (depth_mm > 0),
  material    text,
  color       text,
  qty         integer not null default 1 check (qty > 0),
  sale_price  bigint not null default 0 check (sale_price >= 0),
  sketch_url  text,
  notes       text
);
create index on order_items (order_id);

create table order_item_costs (
  order_item_id  uuid primary key references order_items(id) on delete cascade,
  company_id     uuid not null references companies(id) on delete cascade,
  cost_price     bigint not null check (cost_price >= 0)
);

-- Buyurtma summasini qatorlardan avtomatik hisoblash
create or replace function orders_recalc_total()
returns trigger language plpgsql security definer set search_path = public as $$
declare oid uuid := coalesce(new.order_id, old.order_id);
begin
  update orders o
  set sale_total = coalesce((select sum(qty * sale_price) from order_items where order_id = oid), 0),
      updated_at = now()
  where o.id = oid;
  return null;
end $$;
create trigger order_items_recalc
  after insert or update or delete on order_items
  for each row execute function orders_recalc_total();

create table order_stages (
  id           uuid primary key default gen_random_uuid(),
  company_id   uuid not null references companies(id) on delete cascade,
  order_id     uuid not null references orders(id) on delete cascade,
  stage        production_stage not null,
  started_at   timestamptz not null default now(),
  finished_at  timestamptz,
  due_at       timestamptz,
  changed_by   uuid references members(id) on delete set null,
  changed_by_factory boolean not null default false,
  photo_url    text,
  note         text
);
create index on order_stages (order_id, started_at);

-- ---------------------------------------------------------------------
-- To'lovlar va yetkazish
-- ---------------------------------------------------------------------
create table payments (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null references companies(id) on delete cascade,
  order_id    uuid references orders(id) on delete restrict,
  direction   payment_direction not null,
  kind        payment_kind not null,
  amount      bigint not null check (amount > 0),
  method      payment_method not null,
  paid_at     timestamptz not null default now(),
  note        text,
  created_by  uuid references members(id) on delete set null,
  created_at  timestamptz not null default now()
);
create index on payments (company_id, paid_at);
create index on payments (order_id);

create table deliveries (
  id                     uuid primary key default gen_random_uuid(),
  company_id             uuid not null references companies(id) on delete cascade,
  order_id               uuid not null references orders(id) on delete cascade,
  driver_id              uuid references members(id) on delete set null,
  scheduled_at           timestamptz not null,
  status                 delivery_status not null default 'planned',
  cost                   bigint not null default 0 check (cost >= 0),
  handover_photo_url     text,
  customer_signature_url text,
  note                   text,
  created_at             timestamptz not null default now()
);
create index on deliveries (company_id, scheduled_at);
create index on deliveries (driver_id);

-- ---------------------------------------------------------------------
-- Harakatlar jurnali
-- ---------------------------------------------------------------------
create table activity_log (
  id          bigint generated always as identity primary key,
  company_id  uuid not null references companies(id) on delete cascade,
  actor_id    uuid,                     -- auth.users.id
  entity      text not null,
  entity_id   uuid,
  action      text not null,            -- insert / update / delete
  diff        jsonb,
  created_at  timestamptz not null default now()
);
create index on activity_log (company_id, created_at desc);

create or replace function log_activity()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  rec   jsonb := to_jsonb(coalesce(new, old));
  oldj  jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  newj  jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
  d     jsonb;
begin
  if tg_op = 'UPDATE' then
    select jsonb_object_agg(k, jsonb_build_object('old', oldj -> k, 'new', newj -> k))
      into d
    from jsonb_object_keys(newj) k
    where (oldj -> k) is distinct from (newj -> k) and k <> 'updated_at';
    if d is null then return null; end if;
  else
    d := coalesce(newj, oldj);
  end if;

  insert into activity_log (company_id, actor_id, entity, entity_id, action, diff)
  values (
    (rec ->> 'company_id')::uuid,
    auth.uid(),
    tg_table_name,
    case when rec ? 'id' then (rec ->> 'id')::uuid
         when rec ? 'order_item_id' then (rec ->> 'order_item_id')::uuid
         when rec ? 'product_id' then (rec ->> 'product_id')::uuid end,
    lower(tg_op),
    d
  );
  return null;
end $$;

do $$
declare t text;
begin
  foreach t in array array[
    'members','leads','customers','factories','products','product_costs',
    'orders','order_items','order_item_costs','order_stages','payments','deliveries'
  ] loop
    execute format(
      'create trigger %I_log after insert or update or delete on %I
         for each row execute function log_activity()', t, t);
  end loop;
end $$;

-- updated_at
create or replace function touch_updated_at()
returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;
create trigger leads_touch  before update on leads  for each row execute function touch_updated_at();
create trigger orders_touch before update on orders for each row execute function touch_updated_at();

-- ---------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------
alter table permissions      enable row level security;
alter table companies        enable row level security;
alter table members          enable row level security;
alter table customers        enable row level security;
alter table leads            enable row level security;
alter table factories        enable row level security;
alter table products         enable row level security;
alter table product_costs    enable row level security;
alter table orders           enable row level security;
alter table order_items      enable row level security;
alter table order_item_costs enable row level security;
alter table order_stages     enable row level security;
alter table payments         enable row level security;
alter table deliveries       enable row level security;
alter table activity_log     enable row level security;

create policy "ruxsatlar ro'yxati hammaga" on permissions
  for select to authenticated using (true);

-- Kompaniya
create policy "a'zo ko'radi" on companies
  for select to authenticated using (is_member(id));
create policy "egasi tahrirlaydi" on companies
  for update to authenticated
  using (is_owner(id)) with check (is_owner(id));

-- Xodimlar: hamma hamkasbini ko'radi, faqat team.manage o'zgartiradi
create policy "hamkasblar ko'rinadi" on members
  for select to authenticated using (is_member(company_id));
create policy "jamoani boshqarish: qo'shish" on members
  for insert to authenticated with check (has_perm(company_id, 'team.manage') and role <> 'owner');
create policy "jamoani boshqarish: tahrirlash" on members
  for update to authenticated
  using (has_perm(company_id, 'team.manage'))
  with check (has_perm(company_id, 'team.manage') and (role <> 'owner' or is_owner(company_id)));

-- Mijozlar
create policy "mijozlar: ko'rish" on customers
  for select to authenticated
  using (has_perm(company_id, 'leads.edit') or has_perm(company_id, 'orders.edit')
         or has_perm(company_id, 'orders.view_all') or has_perm(company_id, 'deliveries.edit'));
create policy "mijozlar: yozish" on customers
  for insert to authenticated
  with check (has_perm(company_id, 'leads.edit') or has_perm(company_id, 'orders.edit'));
create policy "mijozlar: tahrirlash" on customers
  for update to authenticated
  using (has_perm(company_id, 'leads.edit') or has_perm(company_id, 'orders.edit'))
  with check (has_perm(company_id, 'leads.edit') or has_perm(company_id, 'orders.edit'));

-- Lidlar: o'ziga biriktirilgan yoki hammasi
create policy "lidlar: ko'rish" on leads
  for select to authenticated
  using (has_perm(company_id, 'leads.view_all')
         or (is_member(company_id) and assigned_to = current_member_id(company_id)));
create policy "lidlar: yaratish" on leads
  for insert to authenticated with check (has_perm(company_id, 'leads.edit'));
create policy "lidlar: tahrirlash" on leads
  for update to authenticated
  using (has_perm(company_id, 'leads.edit')
         and (has_perm(company_id, 'leads.view_all') or assigned_to = current_member_id(company_id)))
  with check (has_perm(company_id, 'leads.edit'));

-- Zavodlar va mahsulotlar
create policy "zavodlar: ko'rish" on factories
  for select to authenticated
  using (has_perm(company_id, 'factories.view') or has_perm(company_id, 'factories.edit'));
create policy "zavodlar: yozish" on factories
  for all to authenticated
  using (has_perm(company_id, 'factories.edit')) with check (has_perm(company_id, 'factories.edit'));

create policy "mahsulotlar: ko'rish" on products
  for select to authenticated using (is_member(company_id));
create policy "mahsulotlar: yozish" on products
  for all to authenticated
  using (has_perm(company_id, 'factories.edit')) with check (has_perm(company_id, 'factories.edit'));

create policy "mahsulot tannarxi: faqat costs.view" on product_costs
  for select to authenticated using (has_perm(company_id, 'costs.view'));
create policy "mahsulot tannarxi: yozish" on product_costs
  for all to authenticated
  using (has_perm(company_id, 'costs.view') and has_perm(company_id, 'factories.edit'))
  with check (has_perm(company_id, 'costs.view') and has_perm(company_id, 'factories.edit'));

-- Buyurtmalar
create policy "buyurtmalar: ko'rish" on orders
  for select to authenticated
  using (has_perm(company_id, 'orders.view_all')
         or (is_member(company_id) and manager_id = current_member_id(company_id))
         or exists (select 1 from deliveries d
                    where d.order_id = orders.id and d.driver_id = current_member_id(orders.company_id)));
create policy "buyurtmalar: yaratish" on orders
  for insert to authenticated with check (has_perm(company_id, 'orders.edit'));
create policy "buyurtmalar: tahrirlash" on orders
  for update to authenticated
  using ((has_perm(company_id, 'orders.edit')
          and (has_perm(company_id, 'orders.view_all') or manager_id = current_member_id(company_id)))
         or has_perm(company_id, 'production.edit'))
  with check (is_member(company_id));

create policy "buyurtma qatorlari: ko'rish" on order_items
  for select to authenticated
  using (exists (select 1 from orders o where o.id = order_id));  -- orders RLS'i ishlaydi
create policy "buyurtma qatorlari: yozish" on order_items
  for all to authenticated
  using (has_perm(company_id, 'orders.edit') and exists (select 1 from orders o where o.id = order_id))
  with check (has_perm(company_id, 'orders.edit') and exists (select 1 from orders o where o.id = order_id));

create policy "qator tannarxi: faqat costs.view" on order_item_costs
  for select to authenticated using (has_perm(company_id, 'costs.view'));
create policy "qator tannarxi: yozish" on order_item_costs
  for all to authenticated
  using (has_perm(company_id, 'costs.view') and has_perm(company_id, 'orders.edit'))
  with check (has_perm(company_id, 'costs.view') and has_perm(company_id, 'orders.edit'));

create policy "bosqichlar: ko'rish" on order_stages
  for select to authenticated
  using (exists (select 1 from orders o where o.id = order_id));
create policy "bosqichlar: yozish" on order_stages
  for insert to authenticated with check (has_perm(company_id, 'production.edit'));
create policy "bosqichlar: yopish" on order_stages
  for update to authenticated
  using (has_perm(company_id, 'production.edit')) with check (has_perm(company_id, 'production.edit'));

-- To'lovlar: mijozdan kelganini money.view ko'radi; zavodga to'lov = tannarx, costs.view kerak
create policy "to'lovlar: ko'rish" on payments
  for select to authenticated
  using (has_perm(company_id, 'money.view')
         and (direction = 'in' or has_perm(company_id, 'costs.view')));
create policy "to'lovlar: kiritish" on payments
  for insert to authenticated
  with check (has_perm(company_id, 'money.edit')
              and (direction = 'in' or has_perm(company_id, 'costs.view')));
-- To'lovni tahrirlash/o'chirish yo'q: xato bo'lsa, qaytarish (refund) yoziladi

-- Yetkazish
create policy "yetkazish: ko'rish" on deliveries
  for select to authenticated
  using (has_perm(company_id, 'deliveries.view_all')
         or (is_member(company_id) and driver_id = current_member_id(company_id)));
create policy "yetkazish: rejalash" on deliveries
  for insert to authenticated with check (has_perm(company_id, 'deliveries.edit'));
create policy "yetkazish: yangilash" on deliveries
  for update to authenticated
  using (has_perm(company_id, 'deliveries.edit')
         or (is_member(company_id) and driver_id = current_member_id(company_id)))
  with check (is_member(company_id));

-- Jurnal: faqat o'qish (yozishni trigger qiladi)
create policy "jurnal: ko'rish" on activity_log
  for select to authenticated using (has_perm(company_id, 'log.view'));

-- ---------------------------------------------------------------------
-- Ko'rinishlar (foyda va qarzlar). security_invoker: RLS chaqiruvchiga qo'llanadi,
-- shuning uchun costs.view bo'lmagan xodim tannarx ustunlarini bo'sh (null) ko'radi.
-- ---------------------------------------------------------------------
create view order_finance with (security_invoker = true) as
select
  o.id as order_id,
  o.company_id,
  o.number,
  o.status,
  o.sale_total - o.discount as revenue,
  coalesce(pin.total, 0)  as paid_by_customer,
  (o.sale_total - o.discount) - coalesce(pin.total, 0) as customer_debt,
  cst.total               as cost_total,
  pout.total              as paid_to_factory,
  cst.total - coalesce(pout.total, 0) as factory_debt,
  coalesce(dl.total, 0)   as delivery_cost,
  (o.sale_total - o.discount) - cst.total - coalesce(dl.total, 0) as profit
from orders o
left join lateral (
  select sum(case when kind = 'refund' then -amount else amount end) total
  from payments where order_id = o.id and direction = 'in') pin on true
left join lateral (
  select sum(amount) total from payments
  where order_id = o.id and direction = 'out' and kind = 'factory') pout on true
left join lateral (
  select sum(oi.qty * c.cost_price) total
  from order_items oi join order_item_costs c on c.order_item_id = oi.id
  where oi.order_id = o.id) cst on true
left join lateral (
  select sum(cost) total from deliveries where order_id = o.id) dl on true;

-- Kechikayotgan buyurtmalar (deadline o'tgan yoki 3 kun qolgan, hali topshirilmagan)
create view late_orders with (security_invoker = true) as
select o.id, o.company_id, o.number, o.status, o.deadline, o.factory_id, o.manager_id,
       (o.deadline - current_date) as days_left
from orders o
where o.deadline is not null
  and o.status not in ('delivered', 'closed', 'cancelled')
  and o.deadline - current_date <= 3;

grant select on order_finance, late_orders to authenticated;
