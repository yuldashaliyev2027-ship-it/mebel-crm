# Productionga chiqarish (faqat Boss tasdig'idan keyin)

Hech bir qadam avtomatik emas. Har biri alohida tasdiq bilan.

1. **Zaxira.** GitHub → Settings → Secrets → Actions: `SUPABASE_DB_URL`, `BACKUP_PASSPHRASE`. Keyin Actions → "DB backup" → Run. Natija: shifrlangan artifact (30 kun) + alohida bazaga tiklash sinovi. Batafsil: BACKUP_GUIDE.md. Zaxirasiz keyingi qadamga o'tilmaydi.
2. **Faqat o'qish tekshiruvi:** `scripts/db/prod_readonly_reconcile.sql`, `scripts/db/fixes/test_links_preview.sql`.
3. **Migratsiyalar** (prod'da hozir 0001–0022, 0040, 0041):
   0023 → 0024 → 0025 → 0026 (finance) → 0042 → 0043 → 0044 → 0045 → 0046.
   Har biridan keyin `payments/orders/leads` soni va `cash_totals`ni solishtiring.
4. **TEST bog'lanishni tuzatish:** `scripts/db/fixes/test_links_apply.sql` (hech narsa o'chirmaydi, audit yozadi; qaytarish: `test_links_down.sql`).
5. **Kod:** `claude/ibrat-os-integration` → PR → review → `main`ga merge.
6. **Vercel:** production env'da `SUPABASE_SERVICE_ROLE_KEY`, `CRON_SECRET`, `TELEGRAM_*`. AI kalitlari faqat Boss limitni tasdiqlagach (`AI_LLM_ENABLED=false` default, taklif $5/oy).
7. **Tutun sinovi:** /dashboard (davrlar), /pul, /agentlik, /agentlik/kontent, /agentlik/integratsiyalar, /buyurtmalar; Telegram /profit /debts faqat Boss ID'dan.
8. Muammo bo'lsa: ROLLBACK_PLAN.md.
