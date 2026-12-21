# Audit topilmalari (umumiy ro'yxat)

13 ta Codex QA topilmasi: docs/audit/QA_FINDINGS.md (hammasi ✅, root cause / fayl / test bilan).

Bu sessiyada topilganlar:

| ID | Muammo | Root cause | Fayl | Tuzatish | Regression test |
|---|---|---|---|---|---|
| N-01 | /pul "Debitorlar" va bosh panel qarzdorlar soni TEST buyurtmalarni ham sanardi | `debtors` view (0005) `is_test` filtrisiz | `supabase/migrations/0044_debtors_real_only.sql` | view: `and not f.is_test` | `supabase/tests/debtors_test.sql` |
| N-02 | Admin kalit yo'q bo'lsa 6 joyda HTTP 500 | `createAdminClient()` throw qiladi | sozlamalar, integratsiyalar, zavod/[token], api/leads/in, api/meta/* | `tryCreateAdminClient` → xabar yoki 503 | kalitsiz ilovada 0 ta 500 (qo'lda skript, TEST_RESULTS.md) |
| N-03 | Kassa CSV eksporti TEST to'lovlarni qo'shardi, 23:59:59 chegarasi, 1000 qatorda kesilardi | finance tarmog'idagi eski so'rov | `app/(app)/pul/eksport/route.ts` (integratsiya) | `is_test=false`, yarim ochiq oraliq, 1000 talik sahifalash | CSV'da TEST yo'q (probe) |
| N-04 | Prod: 1 TEST buyurtma real mijozda | 0042 dan oldingi kiritish | prod ma'lumot | o'chirilmadi, faqat hisobot | `prod_readonly_reconcile.sql` |
| N-05 | Lint sozlanmagan | ESLint konfiguratsiyasi yo'q edi | `eslint.config.mjs` | next/core-web-vitals + typescript | `npm run lint` 0 xato |
