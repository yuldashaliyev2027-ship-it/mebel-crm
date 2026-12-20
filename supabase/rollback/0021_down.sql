-- 0021 rollback (faqat kerak bo'lsa). Enum qiymatlari qoladi (Postgres o'chira olmaydi),
-- ma'lumotlar eski bosqich/holatlarga qaytariladi va yangi triggerlar olib tashlanadi.
-- Eski funksiya matnlari: git'dagi 0005/0004/0006/0015/0017/0019 migratsiyalari
-- (git show d07b0b4:supabase/migrations/<fayl>) — ushbu skriptdan keyin qayta qo'llang.
begin;
drop trigger if exists payments_mark_advance on payments;
drop trigger if exists orders_convert_lead on orders;
drop trigger if exists lead_events_first_response on lead_events;

alter table orders disable trigger user;
update orders set status = 'confirmed'  where status = 'advance_paid';
update orders set status = 'ready'      where status = 'quality_check';
update orders set status = 'delivering' where status = 'installing';
alter table orders enable trigger user;

alter table leads disable trigger user;
update leads set stage = 'new'       where stage = 'awaiting_contact';
update leads set stage = 'contacted' where stage = 'qualified';
update leads set stage = 'offer'     where stage = 'negotiation';
update leads set stage = 'won'       where stage = 'converted';
alter table leads enable trigger user;
commit;
