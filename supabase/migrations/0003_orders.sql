-- =====================================================================
-- Mebel CRM — 0003: buyurtmalar, zavodlar, katalog
--   * save_order(jsonb): buyurtmani bitta tranzaksiyada yaratish/tahrirlash
--     - liddan ochilsa lid "yutildi"ga o'tadi va mijoz bog'lanadi
--     - mijoz telefon bo'yicha topiladi yoki yaratiladi
--     - qatorlar id bo'yicha yangilanadi: tannarxni ko'rmaydigan xodim tahrirlasa ham
--       egasi kiritgan tannarx O'CHMAYDI
--   * status o'tishlari qoidasi (zavodsiz yuborib bo'lmaydi va h.k.)
--   * buyurtma fayllari (eskiz, rasm) uchun Storage bucket
-- =====================================================================

-- ---------------------------------------------------------------------
-- Status qoidalari
-- ---------------------------------------------------------------------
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
    when 'ready'           then array['delivering', 'delivered']
    when 'delivering'      then array['ready', 'delivered']
    when 'delivered'       then array['closed']
    when 'closed'          then array[]::text[]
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

create trigger orders_status_guard
  before update of status on orders
  for each row execute function orders_status_guard();

-- Zavodga yuborilgan buyurtma tarkibi o'zgarmaydi (zavod allaqachon kesishni boshlagan bo'lishi mumkin)
create or replace function order_items_lock()
returns trigger language plpgsql as $$
declare st order_status;
begin
  select status into st from orders where id = coalesce(new.order_id, old.order_id);
  if st is not null and st not in ('draft', 'confirmed') then
    raise exception 'Zavodga yuborilgan buyurtma tarkibini o''zgartirib bo''lmaydi. Avval "Tasdiqlangan"ga qaytaring.';
  end if;
  return coalesce(new, old);
end $$;

create trigger order_items_lock
  before insert or update or delete on order_items
  for each row execute function order_items_lock();

-- ---------------------------------------------------------------------
-- save_order
-- p jsonb:
-- {
--   "id": null | uuid,                      -- null = yangi
--   "company_id": uuid,
--   "lead_id": uuid | null,
--   "customer": {"id": uuid} | {"full_name": "...", "phone": "+998...", "address": "..."},
--   "factory_id": uuid | null,              -- factories.view/edit bo'lmasa e'tiborga olinmaydi
--   "deadline": "2027-01-20" | null,
--   "delivery_address": "...", "notes": "...", "discount": 0,
--   "items": [{"id": uuid|null, "product_id": uuid|null, "title": "...",
--              "width_mm": 3000, "height_mm": 2200, "depth_mm": 600,
--              "material": "...", "color": "...", "qty": 1, "sale_price": 12000000,
--              "cost_price": 8500000|null, "sketch_url": "...", "notes": "..."}]
-- }
-- ---------------------------------------------------------------------
create or replace function save_order(p jsonb)
returns uuid language plpgsql security invoker set search_path = public as $$
declare
  v_cid        uuid := (p ->> 'company_id')::uuid;
  v_oid        uuid := nullif(p ->> 'id', '')::uuid;
  v_lead    uuid := nullif(p ->> 'lead_id', '')::uuid;
  v_cust       uuid := nullif(p -> 'customer' ->> 'id', '')::uuid;
  v_phone      text := nullif(trim(p -> 'customer' ->> 'phone'), '');
  v_can_fact   boolean := has_perm(v_cid, 'factories.view') or has_perm(v_cid, 'factories.edit');
  v_can_cost   boolean := has_perm(v_cid, 'costs.view');
  v_it         jsonb;
  v_item    uuid;
  v_keep   uuid[] := '{}';
begin
  if not has_perm(v_cid, 'orders.edit') then
    raise exception 'Buyurtma yaratish yoki tahrirlashga ruxsat yo''q';
  end if;
  if jsonb_array_length(coalesce(p -> 'items', '[]')) = 0 then
    raise exception 'Kamida bitta mahsulot qo''shing';
  end if;

  -- Mijoz
  if v_lead is not null and v_oid is null then
    v_cust := win_lead(v_lead);
  end if;
  if v_cust is null then
    if v_phone is null then
      raise exception 'Mijoz telefoni kerak';
    end if;
    select id into v_cust from customers
    where company_id = v_cid
      and right(regexp_replace(customers.phone, '\D', '', 'g'), 9) = right(regexp_replace(v_phone, '\D', '', 'g'), 9)
    limit 1;
    if v_cust is null then
      insert into customers (company_id, full_name, phone, address)
      values (v_cid, coalesce(nullif(trim(p -> 'customer' ->> 'full_name'), ''), 'Mijoz'), v_phone,
              nullif(p -> 'customer' ->> 'address', ''))
      returning id into v_cust;
    end if;
  end if;

  -- Buyurtma
  if v_oid is null then
    insert into orders (company_id, customer_id, lead_id, factory_id, manager_id,
                        deadline, delivery_address, notes, discount)
    values (v_cid, v_cust, v_lead,
            case when v_can_fact then nullif(p ->> 'factory_id', '')::uuid end,
            current_member_id(v_cid),
            nullif(p ->> 'deadline', '')::date,
            nullif(p ->> 'delivery_address', ''),
            nullif(p ->> 'notes', ''),
            coalesce(nullif(p ->> 'discount', '')::bigint, 0))
    returning id into v_oid;
  else
    update orders set
      customer_id      = v_cust,
      factory_id       = case when v_can_fact then nullif(p ->> 'factory_id', '')::uuid else factory_id end,
      deadline         = nullif(p ->> 'deadline', '')::date,
      delivery_address = nullif(p ->> 'delivery_address', ''),
      notes            = nullif(p ->> 'notes', ''),
      discount         = coalesce(nullif(p ->> 'discount', '')::bigint, 0)
    where id = v_oid;
    if not found then
      raise exception 'Buyurtma topilmadi yoki ruxsat yo''q';
    end if;
  end if;

  -- Qatorlar: id bo'yicha yangilash / qo'shish
  for v_it in select * from jsonb_array_elements(p -> 'items') loop
    if nullif(trim(v_it ->> 'title'), '') is null then
      raise exception 'Har bir qatorda mahsulot nomi bo''lishi kerak';
    end if;
    v_item := nullif(v_it ->> 'id', '')::uuid;

    if v_item is not null then
      update order_items set
        product_id = nullif(v_it ->> 'product_id', '')::uuid,
        title      = trim(v_it ->> 'title'),
        width_mm   = nullif(v_it ->> 'width_mm', '')::int,
        height_mm  = nullif(v_it ->> 'height_mm', '')::int,
        depth_mm   = nullif(v_it ->> 'depth_mm', '')::int,
        material   = nullif(v_it ->> 'material', ''),
        color      = nullif(v_it ->> 'color', ''),
        qty        = coalesce(nullif(v_it ->> 'qty', '')::int, 1),
        sale_price = coalesce(nullif(v_it ->> 'sale_price', '')::bigint, 0),
        sketch_url = nullif(v_it ->> 'sketch_url', ''),
        notes      = nullif(v_it ->> 'notes', '')
      where id = v_item and order_id = v_oid;
      if not found then v_item := null; end if;
    end if;

    if v_item is null then
      insert into order_items (company_id, order_id, product_id, title, width_mm, height_mm, depth_mm,
                               material, color, qty, sale_price, sketch_url, notes)
      values (v_cid, v_oid, nullif(v_it ->> 'product_id', '')::uuid, trim(v_it ->> 'title'),
              nullif(v_it ->> 'width_mm', '')::int, nullif(v_it ->> 'height_mm', '')::int,
              nullif(v_it ->> 'depth_mm', '')::int, nullif(v_it ->> 'material', ''),
              nullif(v_it ->> 'color', ''), coalesce(nullif(v_it ->> 'qty', '')::int, 1),
              coalesce(nullif(v_it ->> 'sale_price', '')::bigint, 0),
              nullif(v_it ->> 'sketch_url', ''), nullif(v_it ->> 'notes', ''))
      returning id into v_item;
    end if;
    v_keep := v_keep || v_item;

    -- Tannarx faqat costs.view bilan yoziladi; aks holda mavjudi tegilmaydi
    if v_can_cost and nullif(v_it ->> 'cost_price', '') is not null then
      insert into order_item_costs (order_item_id, company_id, cost_price)
      values (v_item, v_cid, (v_it ->> 'cost_price')::bigint)
      on conflict (order_item_id) do update set cost_price = excluded.cost_price;
    elsif v_can_cost then
      delete from order_item_costs where order_item_id = v_item;
    end if;
  end loop;

  delete from order_items where order_id = v_oid and not (id = any(v_keep));
  return v_oid;
end $$;

-- Mahsulot tanlanganda zavod narxini avtomatik qo'yish uchun (faqat costs.view)
create or replace function product_cost(p_product uuid)
returns bigint language sql stable security invoker set search_path = public as $$
  select cost_price from product_costs where product_id = p_product
$$;

-- ---------------------------------------------------------------------
-- Storage: buyurtma fayllari. Yo'l: <company_id>/<...>/<fayl>
-- Lokal sinovda storage sxemasi yo'q — shuning uchun shartli.
-- ---------------------------------------------------------------------
-- Matnni xavfsiz uuid'ga aylantirish (noto'g'ri bo'lsa null) — Storage siyosatlari uchun
create or replace function try_uuid(t text)
returns uuid language plpgsql immutable as $$
begin
  return t::uuid;
exception when others then
  return null;
end $$;

do $$
begin
  if exists (select 1 from information_schema.schemata where schema_name = 'storage') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('order-files', 'order-files', false, 10485760,
            array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'application/pdf'])
    on conflict (id) do nothing;

    execute $p$
      create policy "buyurtma fayllari: o'qish" on storage.objects
        for select to authenticated
        using (bucket_id = 'order-files' and public.is_member(public.try_uuid((storage.foldername(name))[1])))
    $p$;
    execute $p$
      create policy "buyurtma fayllari: yuklash" on storage.objects
        for insert to authenticated
        with check (bucket_id = 'order-files' and
          (public.has_perm(public.try_uuid((storage.foldername(name))[1]), 'orders.edit')
           or public.has_perm(public.try_uuid((storage.foldername(name))[1]), 'production.edit')))
    $p$;
  end if;
end $$;
