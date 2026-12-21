# Test natijalari (2026-12-21, yakuniy)

Hammasi lokal/izolyatsiyalangan muhitda (Supabase CLI sandbox + lokal PG), sintetik ma'lumot bilan. Production'ga yozilmadi.

| Test | Tarmoq | Natija |
|---|---|---|
| TypeScript (`tsc --noEmit`) | ikkalasi | ✅ |
| Lint (`npm run lint`) | ikkalasi | ✅ 0 xato, 0 ogohlantirish |
| Unit (`npm run test:agency`) | ikkalasi | ✅ 61/61 |
| Integratsiya (`npm run test:integration`, 7 agent mock + Telegram biznes buyruqlari) | agency | ✅ 17/17 |
| SQL (`supabase/tests/run_local.sh`) | agency | ✅ 17 fayl, 239 tekshiruv |
| SQL + finance (0023–0026 bilan, 33 migratsiya) | integratsiya | ✅ 20 fayl, 274 tekshiruv |
| Salbiy nazoratlar (0044siz debtors, 0046siz davr metrikasi) | agency | ✅ kutilgandek FAIL |
| UI E2E (`scripts/demo/ui-e2e.cjs`, 6 viewport) | ikkalasi | ✅ 124/124 (integratsiyada ketma-ket 2 marta) |
| Kontent fabrikasi E2E (`scripts/demo/content-e2e.cjs`) | ikkalasi | ✅ 39/39 |
| Yangi sahifalar (dashboard davrlari, integratsiyalar, kontent, /pul; owner 390/1280, kassir 390) | ikkalasi | ✅ 41/41, siljish yo'q, sir sizmaydi |
| /pul bo'limlari (mobil), CSV | integratsiya | ✅ 200, siljish yo'q, CSV'da TEST yo'q |
| Production build (`next build`) | ikkalasi | ✅ |
| Backup → restore → rollback (0046…0042, 0045) → qayta qo'llash | sbx | ✅ 37 jadval bir xil |
| Shifrlangan backup/restore skriptlari | lokal | ✅ noto'g'ri parol rad, prod nishon bloklangan, bo'sh bo'lmagan nishon bloklangan, repo ichiga yozish bloklangan |
| TEST bog'lanish tuzatish skripti (`test_links_fix_test.sql`) | lokal + prod sxemasi simulyatsiyasi | ✅ 19/19, idempotent, down ishlaydi |
| Interaktiv demo E2E | demo | ✅ 46/46 |
| Vercel preview build | ikkalasi | ✅ READY (lekin prod bazaga ulangani uchun sahifalar 503 — himoya) |
| Prod faqat-o'qish tekshiruvi | prod | ✅ 1 ta TEST buyurtma real mijozga bog'langan, to'lovi 0 |
| Prod to'liq zaxira | prod | 🔐 BLOCKED: GitHub secrets yo'q |

Eslatma: avvalgi 123/124 natijalar kod xatosi emas: (1) Docker o'chib qolgan, (2) kampaniya bosqichlari testi fon ishchisidan oldin tekshirardi — endi 30 s gacha kutadi.
