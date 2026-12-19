-- =====================================================================
-- Mebel CRM — 0005: pul va yetkazish
--   * To'lovni o'chirib bo'lmaydi — faqat sababi bilan "bekor qilinadi" (void_payment)
--   * Mijozdan qarzdan ko'p to'lov olib bo'lmaydi (ortiqcha nol xatosidan himoya)
--   * Topshirilgan va to'liq to'langan buyurtma avtomatik "Yopildi"
--   * Yetkazish holatlari: rejada → yo'lda → topshirildi / topshirilmadi
--     — buyurtma holati avtomatik o'zgaradi
--     — haydovchi topshirishda naqd qoldiqni o'zi kiritadi (money ruxsatisiz)
--   * my_deliveries: haydovchi uchun ro'yxat (mijoz telefoni, manzil, olinadigan summa)
--   * debtors: qarzdor mijozlar
-- =====================================================================

alter table payments
  add column voided_at   timestamptz,
  add column voided_by   uuid references members(id) on delete set null,
  add column void_reason text;

alter table deliveries
  add column started_at       timestamptz,
  add column delivered_at     timestamptz,
  add column failed_reason    text,
  add column collected_amount bigint not null default 0 check (collected_amount >= 0);

-- Bekor qilingan to'lovlar hisobga kirmaydi
create or replace view order_finance with (security_invoker = true) as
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
  from payments where order_id = o.id and direction = 'in' and voided_at is null) pin on true
left join lateral (
  select sum(amount) total from payments
  where order_id = o.id and direction = 'out' and kind = 'factory' and voided_at is null) pout on true
left join lateral (
  select sum(oi.qty * c.cost_price) total
  from order_items oi join order_item_costs c on c.order_item_id = oi.id
  where oi.order_id = o.id) cst on true
left join lateral (
  select sum(cost) total from deliveries where order_id = o.id) dl on true;

-- Yopilgan buyurtma to'lov bekor qilinsa qayta "Topshirildi"ga qaytadi
create or replace function orders_status_guard()
returns trigger language plpgsql as $$
declare
  allowed order_status[];
begin
  if new.status = old.status then return new; end if;

  allowed := case old.status
    when 'draft'           then array['confirmed', 'cancelled']
    when 'confirmed'       then array['draft', 'sent_to_factory', 'cancelled']
    when 'sent_to_factory' then array['confirmed', 'in_production', 'cancelled']
    when 'in_production'   then array['ready', 'cancelled']
    when 'ready'           then array['in_production', 'delivering', 'delivered']
    when 'delivering'      then array['ready', 'delivered']
    when 'delivered'       then array['closed']
    when 'closed'          then array['delivered']   -- to'lov bekor qilinsa qayta ochiladi
    when 'cancelled'       then array['draft']
  end::order_status[];

  if not new.status = any(allowed) then
    raise exception 'Buyurtmani "%" holatidan "%" holatiga o''tkazib bo''lmaydi', old.status, new.status;
  end if;

  if new.status = 'confirmed' and not exists (select 1 from order_items where order_id = new.id) then
    raise exception 'Buyurtmada kamida bitta mahsulot bo''lishi kerak';
  end if;
  if new.status = 'sent_to_factory' and new.factory_id is null then
    raise exception 'Zavodga yuborishdan oldin zavodni tanlang';
  end if;
  return new;
end $$;

-- Mijoz qarzini ruxsatdan qat'i nazar hisoblash (ichki, triggerlar uchun)
create or replace function _customer_debt(p_order uuid)
returns bigint language sql stable security definer set search_path = public as $$
  select (o.sale_total - o.discount) - coalesce((
    select sum(case when kind = 'refund' then -amount else amount end)
    from payments where order_id = o.id and direction = 'in' and voided_at is null), 0)
  from orders o where o.id = p_order
$$;
revoke execute on function _customer_debt(uuid) from public, anon, authenticated;

-- Topshirilgan va qarzi yo'q buyurtmani yopish
create or replace function _try_close_order(p_order uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if (select status from orders where id = p_order) = 'delivered' and _customer_debt(p_order) <= 0 then
    update orders set status = 'closed' where id = p_order;
  end if;
end $$;
revoke execute on function _try_close_order(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- To'lov qoidalari
-- ---------------------------------------------------------------------
create or replace function payments_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  st   order_status;
  debt bigint;
begin
  if new.direction = 'in' and new.kind not in ('advance', 'balance', 'refund', 'other') then
    raise exception 'Mijozdan kirim turi noto''g''ri';
  end if;
  if new.direction = 'out' and new.kind not in ('factory', 'delivery', 'other') then
    raise exception 'Chiqim turi noto''g''ri';
  end if;
  if new.kind = 'factory' and new.order_id is null then
    raise exception 'Zavodga to''lov buyurtmaga bog''lanishi kerak';
  end if;

  if new.order_id is null then
    if new.direction = 'in' and new.kind in ('advance', 'balance', 'refund') then
      raise exception 'Mijoz to''lovi buyurtmaga bog''lanishi kerak';
    end if;
    return new;
  end if;

  select status into st from orders where id = new.order_id;
  if new.direction = 'in' and new.kind in ('advance', 'balance') then
    if st in ('draft', 'cancelled', 'closed') then
      raise exception 'Bu holatdagi buyurtmaga to''lov qabul qilib bo''lmaydi';
    end if;
    debt := _customer_debt(new.order_id);
    if new.amount > debt then
      raise exception 'To''lov qarzdan ko''p. Qolgan qarz: % so''m', debt;
    end if;
  end if;
  if new.kind = 'refund' and new.amount > (
       select coalesce(sum(case when kind = 'refund' then -amount else amount end), 0)
       from payments where order_id = new.order_id and direction = 'in' and voided_at is null) then
    raise exception 'Qaytariladigan summa mijoz to''lagandan ko''p';
  end if;
  return new;
end $$;

create trigger payments_guard
  before insert on payments
  for each row execute function payments_guard();

create or replace function payments_after()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.order_id is not null then
    perform _try_close_order(new.order_id);
  end if;
  return null;
end $$;

create trigger payments_after
  after insert on payments
  for each row execute function payments_after();

-- To'lovni bekor qilish (o'chirish o'rniga)
create or replace function void_payment(p_payment uuid, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
declare p payments;
begin
  select * into p from payments where id = p_payment for update;
  if not found then raise exception 'To''lov topilmadi'; end if;
  if not has_perm(p.company_id, 'money.edit')
     or (p.direction = 'out' and not has_perm(p.company_id, 'costs.view')) then
    raise exception 'To''lovni bekor qilishga ruxsat yo''q';
  end if;
  if p.voided_at is not null then raise exception 'To''lov allaqachon bekor qilingan'; end if;
  if length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'Sababini yozing'; end if;

  update payments set voided_at = now(), voided_by = current_member_id(p.company_id), void_reason = trim(p_reason)
  where id = p_payment;

  -- Yopilgan buyurtmada qarz paydo bo'lsa — qayta "Topshirildi"ga
  if p.order_id is not null and (select status from orders where id = p.order_id) = 'closed'
     and _customer_debt(p.order_id) > 0 then
    update orders set status = 'delivered' where id = p.order_id;
  end if;
end $$;

-- ---------------------------------------------------------------------
-- Yetkazish
-- ---------------------------------------------------------------------
create or replace function deliveries_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (select status from orders where id = new.order_id) not in ('ready') then
    raise exception 'Yetkazishni faqat "Tayyor" buyurtma uchun rejalash mumkin';
  end if;
  if exists (select 1 from deliveries where order_id = new.order_id and status in ('planned', 'on_the_way')) then
    raise exception 'Bu buyurtma uchun yetkazish allaqachon rejalashtirilgan';
  end if;
  new.status := 'planned';
  return new;
end $$;

create trigger deliveries_guard
  before insert on deliveries
  for each row execute function deliveries_guard();

create or replace function set_delivery_status(
  p_delivery  uuid,
  p_status    delivery_status,
  p_note      text default null,
  p_photo     text default null,
  p_collected bigint default 0,
  p_method    payment_method default 'cash'
) returns void language plpgsql security definer set search_path = public as $$
declare
  d   deliveries;
  me  uuid;
  ost order_status;
begin
  select * into d from deliveries where id = p_delivery for update;
  if not found then raise exception 'Yetkazish topilmadi'; end if;
  me := current_member_id(d.company_id);
  if me is null or not (has_perm(d.company_id, 'deliveries.edit') or d.driver_id = me) then
    raise exception 'Bu yetkazishni o''zgartirishga ruxsat yo''q';
  end if;

  if not (
       (d.status = 'planned'    and p_status in ('on_the_way', 'delivered', 'failed'))
    or (d.status = 'on_the_way' and p_status in ('delivered', 'failed'))
  ) then
    raise exception 'Yetkazishni "%"dan "%"ga o''tkazib bo''lmaydi', d.status, p_status;
  end if;

  select status into ost from orders where id = d.order_id;

  if p_status = 'on_the_way' then
    update deliveries set status = 'on_the_way', started_at = now() where id = d.id;
    if ost = 'ready' then update orders set status = 'delivering' where id = d.order_id; end if;

  elsif p_status = 'delivered' then
    if p_photo is null then
      raise exception 'Topshirish rasmini yuklang (mebel o''rnatilgan joyda)';
    end if;
    if coalesce(p_collected, 0) < 0 then raise exception 'Summa noto''g''ri'; end if;
    update deliveries set status = 'delivered', delivered_at = now(),
           started_at = coalesce(started_at, now()), handover_photo_url = p_photo,
           collected_amount = coalesce(p_collected, 0),
           note = coalesce(nullif(trim(p_note), ''), note)
    where id = d.id;
    if ost in ('ready', 'delivering') then
      update orders set status = 'delivered' where id = d.order_id;
    end if;
    if coalesce(p_collected, 0) > 0 then
      -- payments_guard qarzdan ko'p bo'lsa rad etadi — hammasi bekor bo'ladi
      insert into payments (company_id, order_id, direction, kind, amount, method, note, created_by)
      values (d.company_id, d.order_id, 'in', 'balance', p_collected, coalesce(p_method, 'cash'),
              'Yetkazishda olindi', me);
    end if;
    perform _try_close_order(d.order_id);

  elsif p_status = 'failed' then
    if length(trim(coalesce(p_note, ''))) < 3 then
      raise exception 'Nega topshirilmaganini yozing';
    end if;
    update deliveries set status = 'failed', failed_reason = trim(p_note) where id = d.id;
    if ost = 'delivering' then update orders set status = 'ready' where id = d.order_id; end if;
  end if;
end $$;

-- Haydovchi va dispetcher uchun ro'yxat. Haydovchi money ruxsatisiz ham
-- olinadigan summani ko'radi, lekin boshqa to'lov tafsilotlarini emas.
create or replace function my_deliveries(p_company uuid, p_from date, p_to date)
returns table (
  id               uuid,
  order_id         uuid,
  number           text,
  scheduled_at     timestamptz,
  status           delivery_status,
  driver_id        uuid,
  driver_name      text,
  customer_name    text,
  customer_phone   text,
  address          text,
  items_summary    text,
  to_collect       bigint,
  collected_amount bigint,
  note             text,
  failed_reason    text,
  cost             bigint
) language sql stable security definer set search_path = public as $$
  select d.id, d.order_id, o.number, d.scheduled_at, d.status, d.driver_id, m.full_name,
         c.full_name, c.phone, coalesce(o.delivery_address, c.address),
         (select string_agg(i.title || case when i.qty > 1 then ' ×' || i.qty else '' end, ', ')
            from order_items i where i.order_id = o.id),
         greatest(_customer_debt(o.id), 0),
         d.collected_amount, d.note, d.failed_reason,
         case when has_perm(p_company, 'deliveries.edit') then d.cost end
  from deliveries d
  join orders o on o.id = d.order_id
  join customers c on c.id = o.customer_id
  left join members m on m.id = d.driver_id
  where d.company_id = p_company
    and is_member(p_company)
    and (has_perm(p_company, 'deliveries.view_all') or d.driver_id = current_member_id(p_company))
    and (d.scheduled_at at time zone 'Asia/Tashkent')::date between p_from and p_to
  order by d.scheduled_at
$$;

-- Qarzdorlar
create view debtors with (security_invoker = true) as
select f.order_id, f.company_id, f.number, f.status, f.revenue, f.paid_by_customer, f.customer_debt,
       o.deadline, o.manager_id, c.id as customer_id, c.full_name as customer_name, c.phone as customer_phone,
       (select max(paid_at) from payments p
         where p.order_id = f.order_id and p.direction = 'in' and p.voided_at is null) as last_paid_at
from order_finance f
join orders o on o.id = f.order_id
join customers c on c.id = o.customer_id
where f.customer_debt > 0 and f.status not in ('draft', 'cancelled');

grant select on order_finance, debtors to authenticated;

-- ---------------------------------------------------------------------
-- Storage: haydovchi topshirish rasmini yuklay olsin (har qanday faol xodim, o'z kompaniyasi papkasiga)
-- ---------------------------------------------------------------------
do $$
begin
  if exists (select 1 from information_schema.schemata where schema_name = 'storage') then
    execute $p$ drop policy if exists "buyurtma fayllari: yuklash" on storage.objects $p$;
    execute $p$
      create policy "buyurtma fayllari: yuklash" on storage.objects
        for insert to authenticated
        with check (bucket_id = 'order-files' and public.is_member(public.try_uuid((storage.foldername(name))[1])))
    $p$;
  end if;
end $$;
