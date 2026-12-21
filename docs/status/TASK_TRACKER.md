# Vazifalar

| # | Vazifa | Holat | Dalil |
|---|---|---|---|
| 1 | P0-01…P2-03 (13 ta audit topilmasi) | ✅ | docs/audit/QA_FINDINGS.md, SQL/unit/integratsiya testlari |
| 2 | Admin kalitsiz 500 — qolgan sahifalar (sozlamalar, integratsiyalar, zavod portal, leads/in, meta webhook/callback) | ✅ | 6af4f2a; kalitsiz ilova: 9 sahifa 200, API 503/401/307, 0 ta 500 |
| 3 | Debitorlar va bosh panel qarzdorlar soni TEST'ni sanardi | ✅ | 0044 + `debtors_test.sql` (0044siz FAIL, bilan PASS) |
| 4 | Kassa CSV eksporti: TEST, 23:59:59, 1000 qator chegarasi | ✅ | integratsiya tarmog'ida; CSV'da TEST yo'q |
| 5 | Agency + Finance birlashmasi | ✅ | `claude/ibrat-os-integration`; /pul ziddiyati qo'lda hal qilindi |
| 6 | Lint sozlash | ✅ | `npm run lint`: 0 xato, 6 ogohlantirish |
| 7 | Interaktiv demo | ✅ | artifact + `docs/demo/ibrat-os-demo.html`, 46/46 |
| 8 | Prod faqat-o'qish tekshiruvi | ✅ | PROJECT_STATUS.md |
| 9 | Prod to'liq zaxira | 🟡 BLOCKED | shifrlangan doimiy joy yo'q |
| 10 | Prod migratsiya 0023–0026, 0042–0044 | ⏸ Boss tasdig'i | DEPLOYMENT_GUIDE.md |
| 11 | Jonli Vercel preview (alohida test baza bilan) | 🟡 BLOCKED | bepul Supabase limiti to'lgan |
| 12 | Haqiqiy AI provayder | ⏸ Boss tasdig'i (pullik) | INTEGRATION_STATUS.md |
| 13 | Real app: Telegram /profit /debts /approve, integratsiyalar markazi, dashboard davr filtrlari | ⚪ qisman | demoda bor; real ilovada bir qismi (NEXT_ACTIONS.md) |
