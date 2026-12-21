-- TEST buyurtma/lid ↔ REAL mijoz bog'lanishini tuzatish.
-- ⛔ Production'da faqat Boss'ning alohida tasdig'idan keyin ishga tushiriladi.
--
-- Nima qiladi (bitta tranzaksiya, idempotent):
--   1. Har bir kompaniya uchun bitta "TEST mijoz (ajratilgan)" kartasi (is_test=true) yaratadi
--      yoki mavjudini qayta ishlatadi. Real mijozning ismi/telefoni NUSXALANMAYDI
--      (telefon 'TEST' — unikal telefon indeksiga tushmaydi, real raqam bilan to'qnashmaydi).
--   2. TEST buyurtmalar va TEST lidlarni real mijozdan shu TEST kartaga ko'chiradi.
--   3. Har bir o'zgarishni activity_log'ga (action='test_link_fix', diff: eski/yangi mijoz) yozadi.
--   4. Oxirida tekshiradi: TEST↔real bog'lanish qolmasligi shart, aks holda HAMMASI bekor qilinadi.
-- Nima QILMAYDI: hech qanday mijoz, buyurtma, lid yoki to'lovni o'chirmaydi; real yozuvlarni
--   o'zgartirmaydi; real lidga bog'langan TEST buyurtmani tegmaydi (qo'lda ko'rish uchun xabar beradi).
create or replace function pg_temp.fix_test_links() returns jsonb language plpgsql as $$
declare
  r record;
  total_o int := 0;
  total_l int := 0;
  tc uuid;
  n_orders int := 0;
  n_leads int := 0;
  n_skipped int := 0;
begin
  for r in
    select distinct o.company_id from orders o join customers c on c.id = o.customer_id
    where o.is_test and not c.is_test
    union
    select distinct l.company_id from leads l join customers c on c.id = l.customer_id
    where l.is_test and not c.is_test
  loop
    select id into tc from customers
    where company_id = r.company_id and is_test and full_name = 'TEST mijoz (ajratilgan)'
    order by created_at limit 1;
    if tc is null then
      insert into customers (company_id, full_name, phone, notes, is_test)
      values (r.company_id, 'TEST mijoz (ajratilgan)', 'TEST',
              'Avtomatik: real mijozga xato bog''langan TEST yozuvlar shu kartaga ko''chirildi', true)
      returning id into tc;
      insert into activity_log (company_id, entity, entity_id, action, diff)
      values (r.company_id, 'customers', tc, 'test_link_fix', jsonb_build_object('created_test_customer', tc));
    end if;

    -- TEST lidlar (avval lid: 0042 triggeri lid va mijoz konteksti bir xil bo'lishini talab qiladi)
    with moved as (
      update leads l set customer_id = tc
      from customers c
      where c.id = l.customer_id and l.company_id = r.company_id and l.is_test and not c.is_test
      returning l.id, c.id as old_customer
    )
    insert into activity_log (company_id, entity, entity_id, action, diff)
    select r.company_id, 'leads', id, 'test_link_fix',
           jsonb_build_object('customer_id', jsonb_build_object('old', old_customer, 'new', tc))
    from moved;
    get diagnostics n_leads = row_count;

    -- TEST buyurtmalar (real lidga bog'langanlari bundan mustasno)
    with moved as (
      update orders o set customer_id = tc
      from customers c
      where c.id = o.customer_id and o.company_id = r.company_id and o.is_test and not c.is_test
        and (o.lead_id is null or exists (select 1 from leads l where l.id = o.lead_id and l.is_test))
      returning o.id, c.id as old_customer
    )
    insert into activity_log (company_id, entity, entity_id, action, diff)
    select r.company_id, 'orders', id, 'test_link_fix',
           jsonb_build_object('customer_id', jsonb_build_object('old', old_customer, 'new', tc))
    from moved;
    get diagnostics n_orders = row_count;
    total_o := total_o + n_orders; total_l := total_l + n_leads;
    raise notice 'kompaniya %: % lid, % buyurtma TEST kartaga ko''chirildi', r.company_id, n_leads, n_orders;
  end loop;

  select count(*) into n_skipped from orders o join customers c on c.id = o.customer_id
  where o.is_test and not c.is_test;
  if n_skipped > 0 then
    raise exception 'Bekor qilindi: % ta TEST buyurtma real lidga bog''langan — qo''lda ko''rib chiqish kerak (hech narsa o''zgarmadi)', n_skipped;
  end if;
  if exists (select 1 from leads l join customers c on c.id = l.customer_id where l.is_test and not c.is_test) then
    raise exception 'Bekor qilindi: TEST lid ↔ real mijoz bog''lanishi qoldi';
  end if;
  return jsonb_build_object('orders_moved', total_o, 'leads_moved', total_l);
end $$;

select pg_temp.fix_test_links() as natija;
