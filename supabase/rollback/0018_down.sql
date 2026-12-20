-- 0018 rollback: Customer 360 obyektlarini olib tashlaydi.
-- DIQQAT: birlashtirilgan lid/mijozlar asosiy yozuvda qoladi (merged_into ustuni o'chadi,
-- ko'chirilgan tarix va buyurtmalar qaytmaydi). Enum qiymati 'merge' qoladi (Postgres o'chira olmaydi).
drop view if exists customer_overview;
drop view if exists lead_duplicates;
drop function if exists merge_customers(uuid, uuid);
drop function if exists merge_leads(uuid, uuid);
drop trigger if exists leads_link_customer on leads;
drop function if exists leads_link_customer();
drop trigger if exists orders_redirect_customer on orders;
drop function if exists _redirect_merged_customer();
drop trigger if exists customers_touch on customers;
drop index if exists customers_company_phone_key_uidx;
drop index if exists leads_company_phone_key_idx;
alter table leads     drop column if exists merged_at, drop column if exists merged_into, drop column if exists phone_key;
alter table customers drop column if exists updated_at, drop column if exists merged_at,
                      drop column if exists merged_into, drop column if exists phone_key;
