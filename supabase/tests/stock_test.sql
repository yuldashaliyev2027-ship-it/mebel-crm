-- 0022 sinovi: katalog SKU, ombor harakatlari, rezerv, ko'chirish, inventarizatsiya.
\set ON_ERROR_STOP 1

select as_user('00000000-0000-0000-0000-000000000001');
select create_company('Ombor Test', 'O Egasi', '+998901117777') as cid \gset

-- 1) SKU avtomatik va noyob
insert into products (company_id, name, category, base_price) values (:'cid', 'Ugalok Milano', 'Yumshoq mebel', 7000000) returning id as p1, sku as sku1 \gset
insert into products (company_id, name, category, base_price) values (:'cid', 'Ugalok Roma', 'Yumshoq mebel', 6500000) returning id as p2, sku as sku2 \gset
select case when :'sku1' = 'YUM-0001' and :'sku2' = 'YUM-0002' then 'OK: SKU avtomatik (YUM-0001, YUM-0002)' else 'XATO: ' || :'sku1' || ' ' || :'sku2' end;
do $$ begin
  insert into products (company_id, name, category, sku) select id, 'Nusxa', 'Oshxona', 'yum-0001' from companies where name = 'Ombor Test';
  raise notice 'XATO: takroriy SKU qabul qilindi';
exception when unique_violation then raise notice 'OK: takroriy SKU rad etildi'; end $$;
update products set stock_mode = 'stock', min_stock = 2 where id = :'p1';
insert into product_costs (product_id, company_id, cost_price) values (:'p1', :'cid', 5000000);

-- 2) Omborlar va kirim
insert into warehouses (company_id, name) values (:'cid', 'Ko''rgazma zali') returning id as w1 \gset
insert into warehouses (company_id, name) values (:'cid', 'Sklad') returning id as w2 \gset
select stock_move(:'p1', :'w1', 'in', 5, 'Zavoddan keldi', null, 5000000) is not null as kirim;
select case when on_hand = 5 and available = 5 and not low_stock and stock_value = 25000000
            then 'OK: kirim 5, qiymati 25 mln' else 'XATO: ' || on_hand || '/' || available end
from product_stock where product_id = :'p1';

-- 3) Rezerv va chiqim
select stock_move(:'p1', :'w1', 'reserve', 2, 'MB-0005 uchun') is not null as rezerv;
do $$ begin
  perform stock_move((select id from products where name = 'Ugalok Milano'), (select id from warehouses where name = 'Ko''rgazma zali'), 'reserve', 4);
  raise notice 'XATO: ortiqcha rezerv';
exception when others then raise notice 'OK: %', sqlerrm; end $$;
select case when on_hand = 5 and reserved = 2 and available = 3 then 'OK: rezervdan keyin mavjud 3' else 'XATO' end
from product_stock where product_id = :'p1';
do $$ begin
  perform stock_move((select id from products where name = 'Ugalok Milano'), (select id from warehouses where name = 'Ko''rgazma zali'), 'out', 9);
  raise notice 'XATO: manfiy qoldiq';
exception when others then raise notice 'OK: %', sqlerrm; end $$;

-- 4) Ko'chirish: rezervdagini ko'chirib bo'lmaydi
do $$ begin
  perform stock_transfer((select id from products where name = 'Ugalok Milano'), (select id from warehouses where name = 'Ko''rgazma zali'),
                         (select id from warehouses where name = 'Sklad'), 4);
  raise notice 'XATO: rezervdagi ko''chirildi';
exception when others then raise notice 'OK: %', sqlerrm; end $$;
select stock_transfer(:'p1', :'w1', :'w2', 2) is not null as kochirildi;
select case when (select on_hand from stock_levels where product_id = :'p1' and warehouse_id = :'w1') = 3
             and (select on_hand from stock_levels where product_id = :'p1' and warehouse_id = :'w2') = 2
            then 'OK: ko''chirish 3 + 2' else 'XATO: ko''chirish' end;

-- 5) Inventarizatsiya: sanalganda 1 ta kam chiqdi
select stock_move(:'p1', :'w2', 'adjust', 1, 'Yil oxiri sanog''i') is not null as sanoq;
select case when qty = -1 and kind = 'adjust' then 'OK: inventarizatsiya farqi −1 yozildi' else 'XATO' end
from stock_movements where product_id = :'p1' and kind = 'adjust';
select stock_move(:'p1', :'w1', 'out', 1, 'Sotildi');
select case when available = 1 and low_stock then 'OK: kam qolgan — ogohlantirish (mavjud 1 ≤ min 2)' else 'XATO: ' || available end
from product_stock where product_id = :'p1';

-- 6) Harakatlarni o'zgartirib/o'chirib bo'lmaydi
do $$ begin
  delete from stock_movements where kind = 'in';
  if found then raise notice 'XATO: harakat o''chirildi'; else raise notice 'OK: harakatni o''chirib bo''lmaydi'; end if;
end $$;
do $$ begin
  insert into stock_movements (company_id, product_id, warehouse_id, kind, qty)
  select company_id, id, (select id from warehouses where name = 'Sklad'), 'in', 100 from products where name = 'Ugalok Milano';
  raise notice 'XATO: to''g''ridan-to''g''ri kirim';
exception when insufficient_privilege then raise notice 'OK: to''g''ridan-to''g''ri yozib bo''lmaydi'; end $$;
reset role;

-- 7) Sotuvchi (factories.edit yo'q) ombor harakati qila olmaydi
select as_user('00000000-0000-0000-0000-000000000002');
do $$ begin
  perform stock_move((select id from products where name = 'Ugalok Milano'), (select id from warehouses where name = 'Sklad'), 'in', 1);
  raise notice 'XATO: sotuvchi kirim qildi';
exception when others then raise notice 'OK: sotuvchi — %', sqlerrm; end $$;
reset role;
