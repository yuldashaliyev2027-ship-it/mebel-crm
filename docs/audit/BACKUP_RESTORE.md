# Zaxira va tiklash

Skript: `scripts/db/backup-restore-test.sh` (faqat lokal konteyner).
1. `pg_dump -Fc --schema=public --schema=auth` (518 KB demo bazada).
2. Yangi baza `restore_check` (extensions sxemasi + pgcrypto/uuid-ossp/pg_trgm), `pg_restore --exit-on-error`.
3. Har public jadval uchun qatorlar soni + tartiblangan md5: **36/36 bir xil**. `orders→customers` FK buzilishi: 0.

Production uchun (Boss tasdig'idan keyin, migratsiyadan OLDIN):
- Supabase free planida PITR yo'q → `pg_dump` (Supabase Dashboard → Database → connection string, faqat o'qish) yoki `supabase db dump --linked` (schema) + `--data-only`.
- Zaxira faylini repo'ga QO'YMANG (shaxsiy ma'lumot).
- Tiklash avval yangi izolyatsiyalangan bazaga sinab ko'riladi (yuqoridagi skript bilan bir xil checksum solishtirish).
