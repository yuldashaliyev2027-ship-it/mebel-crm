# Rollback rejasi

Batafsil: docs/audit/ROLLBACK_PLAN.md. Teskari tartibda:

| Qadam | Fayl | Ma'lumotga ta'siri |
|---|---|---|
| 0046 | `supabase/rollback/0046_down.sql` | yo'q (funksiya ta'rifi) |
| 0045 | `supabase/rollback/0045_down.sql` | `content_items` jadvali o'chadi (faqat kontent rejalari) |
| 0044 | `supabase/rollback/0044_down.sql` | yo'q (view ta'rifi) |
| 0043 | `supabase/rollback/0043_down.sql` | dublikat idempotency kalitlari bo'lsa to'xtaydi; CANCELLED → FAILED |
| 0042 | `supabase/rollback/0042_down.sql` | `payments.is_test` `_rollback_0042_payments_is_test`ga saqlanadi |
| 0023–0026 | `supabase/rollback/0026_down.sql` … | finance rollbacklari |
| TEST bog'lanish tuzatish | `scripts/db/fixes/test_links_down.sql` | audit yozuvlaridan eski bog'lanish tiklanadi |
| Kod | Vercel → oldingi production deploymentni "Promote" | yo'q |
| To'liq | `scripts/db/restore.sh` (shifrlangan backupdan, alohida bazaga) | — |

Sinov: `CONTAINER=supabase_db_sbx OUT=… bash scripts/db/backup-restore-test.sh` — down → CRM/to'lovlar o'zgarmadi, up → asl holat bilan bir xil (2026-12-21 PASS).
