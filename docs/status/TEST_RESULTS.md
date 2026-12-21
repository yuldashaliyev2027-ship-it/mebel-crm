# Test natijalari (2026-12-21)

Hammasi lokal/izolyatsiyalangan muhitda, sintetik ma'lumot bilan. Production'ga yozilmadi.

| Test | Tarmoq | Natija |
|---|---|---|
| TypeScript (`tsc --noEmit`) | ikkalasi | ✅ |
| Lint (`npm run lint`) | ikkalasi | ✅ 0 xato, 6 ogohlantirish |
| Unit (`npm run test:agency`) | agency | ✅ 45/45 |
| SQL (`supabase/tests/run_local.sh`) | agency | ✅ 14 fayl, 197 tekshiruv |
| SQL + finance | integratsiya | ✅ 17 fayl, 232 tekshiruv |
| Salbiy nazorat (0044siz debtors testi FAIL bo'lishi) | agency | ✅ FAIL kutilgandek |
| Integratsiya (7 agent, mock, lokal Supabase) | integratsiya | ✅ 14/14 |
| UI E2E (`scripts/demo/ui-e2e.cjs`, 6 viewport) | integratsiya | ✅ 124/124 |
| /pul 7 bo'lim (mobil 390px), CSV | integratsiya | ✅ hammasi 200, siljish yo'q, CSV'da TEST yo'q |
| Admin kalitsiz ilova | agency | ✅ 9 sahifa 200, API 503/401/307 |
| Production build (`next build`) | ikkalasi | ✅ |
| Backup → restore → rollback → qayta qo'llash | integratsiya (sbx) | ✅ 36 jadval bir xil, FK buzilishi 0 |
| Interaktiv demo E2E (`scripts/demo/interactive-e2e.cjs`) | demo | ✅ 46/46 (5 viewport × 20 sahifa, konsol xatosiz) |
| Demo ichidagi moliyaviy testlar (TEST 01–04, QC) | demo | ✅ 20/20 |
| Vercel (PR #1) | agency | 🔄 tekshirilmoqda (NEXT_ACTIONS.md) |
| Prod faqat-o'qish tekshiruvi | prod | ✅ bajarildi, 1 topilma |
| Prod to'liq zaxira | prod | 🟡 BLOCKED |
| RLS policy testlari | SQL ichida (`rls_test.sql`) | ✅ |
