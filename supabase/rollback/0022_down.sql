-- 0022_catalog_stock orqaga qaytarish (ombor tarixi ham o'chadi — avval backup oling)
drop policy if exists "mahsulot rasmlari: yuklash" on storage.objects;
drop function if exists stock_transfer(uuid, uuid, uuid, integer, text);
drop function if exists stock_move(uuid, uuid, stock_move_kind, integer, text, uuid, bigint);
drop view if exists product_stock;
drop view if exists stock_levels;
drop table if exists stock_movements;
drop table if exists warehouses;
drop type if exists stock_move_kind;
drop trigger if exists products_set_sku on products;
drop function if exists products_set_sku();
drop trigger if exists products_touch on products;
drop index if exists products_company_sku_uidx;
drop index if exists products_company_barcode_uidx;
alter table products
  drop column if exists sku, drop column if exists barcode, drop column if exists brand,
  drop column if exists description, drop column if exists width_mm, drop column if exists height_mm,
  drop column if exists depth_mm, drop column if exists material, drop column if exists colors,
  drop column if exists video_url, drop column if exists warranty_months, drop column if exists stock_mode,
  drop column if exists min_stock, drop column if exists updated_at;
