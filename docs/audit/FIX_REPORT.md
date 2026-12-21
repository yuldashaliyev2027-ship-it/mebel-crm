# Fix report

Tarmoq: `claude/laughing-allen-xeet3o` · PR #1 (draft). Main'ga merge YO'Q, production deploy YO'Q, prod bazaga migratsiya YO'Q.

## Commitlar (V4.0)
| Commit | Mazmun |
|---|---|
| 16b2393 | test(sql): xatolarni yashirmaydigan runner + salbiy nazorat |
| 1f6c78b | fix(finance): TEST tranzaksiyalar izolyatsiyasi (0042) |
| 3fe953c | test(sql): prod migratsiya tartibini simulyatsiya |
| 86b7532 | fix(tasks): TEST/real identifikator va idempotentlik (0043) |
| 23b9c34 | fix(cashflow): to'liq davr jami, sahifalash, Toshkent chegaralari |
| 2f0dae7 | fix(preview): muhit izolyatsiyasi (deploy guard, middleware 503) |
| 6f05430 | fix(ceo): ichki ko'rsatkich vs ommaviy narx (kontent turlari) |
| 4f8c36b | fix(worker): provider adapter, mock, timeout/lease/backoff |
| 988213a | fix(build): build bosqichida guard (PR check tuzatildi) |
| 2d13d5f | fix(agency): admin kalit yo'qligi — 500 emas |
| 57c6a59 | fix(ui): agentlarning haqiqiy holati |
| 99a27dc | fix(prompts): prompt paketi turi |
| fd8ed77 | test: moliya va agent regressiya testlari, demo seed, DEMO belgisi |
| 746ec40 | fix(analyst): kassa sof bir xil formula, kampaniyalar sahifasi |
| dc62213 | chore(db): generatsiya qilingan rollback + backup/restore tekshiruvi |
| 243794b | fix(ui): /pul mobil kesilish |

## Asosiy fayllar
- Migratsiyalar: `supabase/migrations/0042_test_isolation_finance.sql`, `0043_agency_hardening.sql`
- Rollback: `supabase/rollback/0042_down.sql`, `0043_down.sql` (generator: `scripts/db/gen_down.py`)
- Kod: `lib/deploy-guard.ts`, `middleware.ts`, `lib/period.ts`, `lib/agency/{qc,ceo,providers,runner,status,payload,llm}.ts`, `lib/supabase/admin.ts`
- UI: `app/(app)/agentlik/**`, `app/(app)/pul/page.tsx`, `app/(app)/layout.tsx` (DEMO belgisi)
- Testlar: `supabase/tests/{test_isolation,agency_hardening}_test.sql`, `tests/agency/*.test.ts`, `tests/integration/agency-campaign.test.ts`, `scripts/demo/ui-e2e.cjs`
- Demo: `scripts/demo/{seed.sql,setup-local.sh,snapshot.cjs}`, `scripts/db/backup-restore-test.sh`
