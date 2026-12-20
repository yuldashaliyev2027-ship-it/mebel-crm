-- =====================================================================
-- 0020: IBRAT BUSINESS OS — 2-bosqich: yangi enum qiymatlari
-- Alohida migratsiya: Postgres yangi enum qiymatini shu tranzaksiyada ishlata olmaydi.
--   Lid voronkasi (9 bosqich): Yangi → Bog'lanish kutilmoqda → Bog'lanildi → Ehtiyoj aniqlandi →
--     Taklif yuborildi → Muzokara → Tasdiqlandi → Buyurtmaga aylandi → Yo'qotildi
--   Buyurtma sikli: + Avans olindi, Sifat nazorati, O'rnatilmoqda
-- =====================================================================
alter type lead_stage add value if not exists 'awaiting_contact' after 'new';
alter type lead_stage add value if not exists 'qualified' after 'contacted';
alter type lead_stage add value if not exists 'negotiation' after 'offer';
alter type lead_stage add value if not exists 'converted' after 'won';

alter type order_status add value if not exists 'advance_paid' after 'confirmed';
alter type order_status add value if not exists 'quality_check' after 'in_production';
alter type order_status add value if not exists 'installing' after 'delivering';
