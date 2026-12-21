# Moliyaviy tekshiruv

Stsenariy (joriy oy, real): kirim 1 000 000 · qaytarish 200 000 · chiqim 100 000 → **sof 700 000**.
TEST: TEST lid → `win_lead` → TEST mijoz → TEST buyurtma → avans 400 000 + 50 000 000 (front `is_test=false` yuborsa ham server TEST qiladi).

| Joy | Kutilgan | Natija | Qanday tekshirildi |
|---|---|---|---|
| `cash_totals` (DB) | 700 000 | ✅ 700 000 | SQL test + seed |
| CRM oylik hisobot `report_month` | 700 000 | ✅ | SQL test |
| Dashboard `dashboard_data` | 700 000 | ✅ | SQL test, UI (TEST summalar yo'q) |
| AI Agentlik `crm_period_metrics` / KPI karta | 700 000 | ✅ "Kassa sof (oy) 700 000" | SQL, integratsiya, UI E2E |
| Analyst real topshiriq | 700 000, TEST yo'q | ✅ | integratsiya testi |
| Moliya (faza-3) `cash_flow` / `profit_loss` opex | 700 000 / 100 000 | ✅ | integratsiya worktree (A1, A2, B) |
| `/pul` real | 700 000, 50 400 000 yo'q | ✅ | UI E2E |
| `/pul` TEST ko'rinishi | 50 400 000 | ✅ | UI E2E |
| 400k TEST avans | realga kirmaydi | ✅ | seed + SQL |
| 502 to'lov | jami 510 000, "502 ta to'lov" | ✅ | SQL + UI E2E (alohida kompaniya) |
| 0/1/499/500/501/1001/10000 to'lov | limit jamiga ta'sir qilmaydi | ✅ | `test_isolation_test.sql` (DB agregat; ro'yxat sahifalangan) |
| Asia/Tashkent chegaralari (23:59:59.5, 00:00) | yarim ochiq oraliq | ✅ | SQL + `tests/agency/period.test.ts` |
| Qaytarish, bekor qilingan (voided), takroriy | to'g'ri ishora / chiqarilgan | ✅ | SQL test |

Eslatma: "Kirim (qaytarishsiz) 800 000" — bu sof EMAS, chiqimdan oldingi raqam; endi har joyda yonida izoh bor.
Faza-3 moliya tarmog'i `/pul` sahifasida hali eski `limit 500`/`lte` versiyaga ega — birlashtirishda shu tarmoqdagi versiya olinishi SHART (MIGRATION_COMPATIBILITY.md).
