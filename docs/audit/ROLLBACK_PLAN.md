# Rollback rejasi

Down skriptlar avtomatik generatsiya qilinadi (`python3 scripts/db/gen_down.py`) — oldingi funksiya ta'riflari asl migratsiyalardan olinadi.

Tartib (teskari): ilova kodini oldingi deployga qaytarish (Vercel → Instant Rollback) → `0043_down.sql` → `0042_down.sql`.

- `0043_down`: takroriy idempotency_key bo'lsa TO'XTAYDI (qo'lda hal qilish). CANCELLED → FAILED (enum qiymati Postgres'da o'chmaydi). Yangi ustunlar o'chiriladi.
- `0042_down`: TEST to'lov bayroqlari `_rollback_0042_payments_is_test` jadvaliga saqlanadi, keyin ustun o'chiriladi. DIQQAT: bu P0-01/P0-02 tuzatishlarini bekor qiladi — TEST pullar yana real hisobotga kiradi.
- Moliya funksiyalari faqat moliya moduli mavjud bo'lsa tiklanadi.

Sinov (lokal, tiklangan nusxada): down → CRM 7 jadval va to'lovlar checksum bir xil → qayta up + TEST bayroqlarini tiklash → biznes jadvallari asl zaxira bilan bir xil (audit jurnalida +2 kutilgan yozuv), sof 700 000. ✅
Eski agentlik rollback: `docs/AGENCY_ROLLBACK.md`, `supabase/rollback/0040_down.sql`.
