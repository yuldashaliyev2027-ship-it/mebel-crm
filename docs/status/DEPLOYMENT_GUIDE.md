# Productionga chiqarish (faqat Boss tasdig'idan keyin)

Hech bir qadam avtomatik emas. Har biri alohida tasdiq bilan.

1. **Zaxira.** Supabase Dashboard → Database → Backups yoki `pg_dump` (DB parol bilan, shifrlangan joyga). Bepul tarifda yuklab olinadigan backup yo'q: kamida `pg_dump` kerak. Zaxirani repoga qo'shmang.
2. **Faqat o'qish tekshiruvi:** `scripts/db/prod_readonly_reconcile.sql` (`begin read only … rollback`).
3. **Migratsiyalar tartibi** (prod'da hozir 0001–0022, 0040, 0041):
   0023 → 0024 → 0025 → 0026 (finance) → 0042 → 0043 → 0044.
   Har biridan keyin: `select count(*) from payments/orders/leads` va `cash_totals` natijasini solishtiring.
4. **Kod:** `claude/ibrat-os-integration` → PR → review → `main`ga merge (Boss tasdig'i bilan).
5. **Vercel:** production env'da `SUPABASE_SERVICE_ROLE_KEY`, `CRON_SECRET`, `TELEGRAM_*` mavjudligini tekshiring. Preview env prod bazaga ulanmasin (deploy-guard 503 qaytaradi).
6. **Tutun sinovi:** /dashboard, /pul (7 bo'lim), /agentlik, /buyurtmalar; Telegram /dashboard faqat Boss ID'dan.
7. Muammo bo'lsa: ROLLBACK_PLAN.md.
