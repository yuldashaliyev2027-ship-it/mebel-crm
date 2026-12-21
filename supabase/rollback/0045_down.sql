-- 0045 rollback: kontent fabrikasini olib tashlash. ⚠️ content_items ma'lumotlari yo'qoladi —
-- production'da avval zaxira oling (scripts/db/backup.sh). Boshqa jadvallarga ta'sir yo'q.
drop table if exists content_items cascade;
drop function if exists content_mark_qc(uuid);
drop function if exists content_decide(uuid, boolean, text);
drop function if exists content_audit();
drop function if exists content_guard();
drop function if exists content_stage_idx(text);
