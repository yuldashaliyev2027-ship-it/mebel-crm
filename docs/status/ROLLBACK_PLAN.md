# Rollback rejasi

Batafsil: docs/audit/ROLLBACK_PLAN.md. Qisqacha, teskari tartibda:

| Qadam | Fayl | Ma'lumotga ta'siri |
|---|---|---|
| 0044 | `supabase/rollback/0044_down.sql` | yo'q (faqat view ta'rifi) |
| 0043 | `supabase/rollback/0043_down.sql` | dublikat idempotency kalitlari bo'lsa to'xtaydi; CANCELLED → FAILED |
| 0042 | `supabase/rollback/0042_down.sql` | `payments.is_test` qiymatlari `_rollback_0042_payments_is_test`ga saqlanadi |
| 0023–0026 | `supabase/rollback/0026_down.sql` … | finance tarmog'idagi rollbacklar |
| Kod | Vercel → oldingi production deploymentni "Promote" | ma'lumotga ta'sir yo'q |

Sinov: `CONTAINER=supabase_db_sbx OUT=… bash scripts/db/backup-restore-test.sh`: down → CRM va to'lovlar o'zgarmadi, up → asl holat bilan bir xil (2026-12-21 PASS).
