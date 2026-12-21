# Regressiya natijalari (2026-12-21)

| Tekshiruv | Holat | Dalil |
|---|---|---|
| TypeScript `tsc --noEmit` | PASS | 0 xato |
| Lint | NOT TESTED | `next lint` loyihada sozlanmagan (interaktiv sozlash so'raydi); ESLint konfiguratsiyasi yo'q |
| Unit (`npm run test:agency`) | PASS | 45/45 |
| SQL (`run_local.sh`, salbiy nazorat bilan) | PASS | 13 fayl / 193 OK; moliya bilan 16 / 228 (A1, A2, B) |
| Integratsiya — 7 agent, mock (`npm run test:integration`) | PASS | 14/14, lokal Supabase |
| Moliyaviy regressiya | PASS | FINANCIAL_VALIDATION.md |
| TEST izolyatsiyasi | PASS | SQL 45 OK + UI |
| UI E2E (`scripts/demo/ui-e2e.cjs`) | PASS | 124/124: 17 sahifa, DEMO belgisi, GET'da yozuv 0, 700k/510k, UI kampaniya, 6 viewport × 6 sahifa (siljish va kesilish) |
| Next build (lokal) | PASS | |
| Vercel preview build (PR #1) | PASS | `Vercel: success` (oldin ERROR edi) |
| Preview smoke | PASS (kutilgan blok) | `/agentlik` → 503 `PREVIEW_DB_IS_PRODUCTION`, baza o'qilmagan |
| Backup → restore → checksum | PASS | 36 jadval son+md5 bir xil, FK buzilishi 0 |
| Rollback (down) → qayta qo'llash | PASS | CRM va to'lovlar o'zgarmadi; sof 700 000 |
| Cron (`/api/cron/agency`) | PASS | 401 kalitsiz; hisobotlar yaratildi; Telegram `sent: 0` (bloklangan) |
| Real Telegram / reklama / pullik AI | NOT TESTED (ataylab) | Ruxsat yo'q — bloklangan |
| Production | NOT TESTED (ataylab) | Ruxsat yo'q |
