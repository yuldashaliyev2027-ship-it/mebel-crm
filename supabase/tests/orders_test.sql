-- 0003 sinovi: rls_test.sql va leads_test.sql dan keyin
\set ON_ERROR_STOP 1
select id as cid from companies where name = 'Baraka Mebel' \gset
select id as fid from factories where company_id = :'cid' limit 1 \gset

-- Sotuvchi: Malika lididan buyurtma ochadi (Malika egasida — sotuvchi ko'rmaydi → xato bo'lishi kerak)
select as_user('00000000-0000-0000-0000-000000000002');
do $$ begin
  perform save_order(jsonb_build_object(
    'company_id', (select company_id from members where user_id = auth.uid()),
    'lead_id', (select id from leads where full_name = 'Malika'),
    'items', '[{"title":"Shkaf","qty":1,"sale_price":5000000}]'::jsonb));
  raise notice 'XATO: begona liddan buyurtma ochildi';
exception when others then raise notice 'OK: begona lid — %', sqlerrm;
end $$;

-- Sotuvchi yangi mijoz bilan buyurtma ochadi, zavod va tannarx yuboradi (e'tiborga olinmasligi kerak)
select save_order(jsonb_build_object(
  'company_id', :'cid',
  'customer', jsonb_build_object('full_name', 'Otabek', 'phone', '+998977001122', 'address', 'Yunusobod 4'),
  'factory_id', :'fid',
  'deadline', (current_date + 20)::text,
  'items', jsonb_build_array(
     jsonb_build_object('title', 'Yotoqxona to''plami', 'width_mm', 1800, 'height_mm', 2000,
                        'material', 'MDF', 'color', 'yong''oq', 'qty', 1, 'sale_price', 18000000, 'cost_price', 1),
     jsonb_build_object('title', 'Tumba', 'qty', 2, 'sale_price', 1500000))
)) as oid \gset
\echo '--- Sotuvchi yaratgan buyurtma: zavod bo''sh, summa 21 mln:'
select number, factory_id is null as zavod_yoq, sale_total from orders where id = :'oid';
reset role;

-- Egasi tannarx va zavodni qo'yadi
select as_user('00000000-0000-0000-0000-000000000001');
select save_order(jsonb_build_object(
  'id', :'oid', 'company_id', :'cid',
  'customer', jsonb_build_object('id', (select customer_id from orders where id = :'oid')),
  'factory_id', :'fid', 'deadline', (current_date + 20)::text,
  'items', (select jsonb_agg(jsonb_build_object('id', id, 'title', title, 'qty', qty, 'sale_price', sale_price,
                     'width_mm', width_mm, 'height_mm', height_mm, 'material', material, 'color', color,
                     'cost_price', case when title = 'Tumba' then 900000 else 12000000 end))
            from order_items where order_id = :'oid')
)) is not null as egasi_saqladi;
reset role;

-- Sotuvchi rangni o'zgartiradi (tannarx yubormaydi) — egasining tannarxi saqlanishi kerak
select as_user('00000000-0000-0000-0000-000000000002');
select save_order(jsonb_build_object(
  'id', :'oid', 'company_id', :'cid',
  'customer', jsonb_build_object('id', (select customer_id from orders where id = :'oid')),
  'items', (select jsonb_agg(jsonb_build_object('id', id, 'title', title, 'qty', qty, 'sale_price', sale_price,
                     'color', 'oq'))
            from order_items where order_id = :'oid')
)) is not null as sotuvchi_saqladi;
reset role;

select as_user('00000000-0000-0000-0000-000000000001');
\echo '--- Egasi: tannarx saqlanganmi (12 000 000 + 2×900 000 = 13 800 000, foyda 7 200 000), zavod saqlanganmi:'
select o.number, f.cost_total, f.profit, o.factory_id is not null as zavod_bor
from orders o join order_finance f on f.order_id = o.id where o.id = :'oid';
select title, color from order_items where order_id = :'oid' order by title;

\echo '--- Status: draft -> sent_to_factory (taqiqlangan)'
do $$ begin
  update orders set status = 'sent_to_factory' where number = 'MB-2026-0002';
  raise notice 'XATO';
exception when others then raise notice 'OK: %', sqlerrm;
end $$;
update orders set status = 'confirmed' where id = :'oid';
update orders set status = 'sent_to_factory' where id = :'oid';
\echo '--- Yuborilgandan keyin tarkibni o''zgartirish (taqiqlangan)'
do $$ begin
  update order_items set qty = 5 where order_id = (select id from orders where status = 'sent_to_factory' limit 1);
  raise notice 'XATO';
exception when others then raise notice 'OK: %', sqlerrm;
end $$;
select number, status from orders order by number;
reset role;
