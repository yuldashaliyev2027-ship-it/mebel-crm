# Keyingi aniq harakatlar

**Boss tasdig'i kerak:**
1. GitHub secrets `SUPABASE_DB_URL`, `BACKUP_PASSPHRASE` qo'shish → prod shifrlangan zaxira (BACKUP_GUIDE.md).
2. Jonli preview bazasi: bepul Supabase limiti to'la (mebel-crm + zayd-market). Variantlar: zayd-market'ni vaqtincha pauza qilish, boshqa Supabase hisobi, yoki Pro (pullik).
3. Prod migratsiyalar 0023–0026, 0042–0046 (DEPLOYMENT_GUIDE.md), zaxiradan keyin.
4. TEST bog'lanish tuzatish skriptini prod'da ishga tushirish.
5. `claude/ibrat-os-integration` → `main` merge va production deploy.
6. AI provayder kaliti va $5/oy limitni tasdiqlash.

**Texnik:** kod qismida ochiq ish yo'q; barcha testlar PASS (TEST_RESULTS.md).
