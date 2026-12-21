-- 0040_ai_agency rollback: AI agentlik jadvallari va funksiyalarini olib tashlaydi.
-- CRM jadvallariga (lid, buyurtma, to'lov) TEGMAYDI. Ishga tushirishdan oldin kerak bo'lsa
-- ai_tasks / ai_reports / ai_audit_log ni eksport qiling — ular o'chadi.
drop table if exists ai_reports, ai_external_actions, ai_errors, ai_audit_log, ai_tasks, ai_counters, ai_control, ai_agents cascade;
drop function if exists ai_review_task(uuid, boolean, text);
drop function if exists ai_finish_task(uuid, boolean, jsonb, text, boolean, text);
drop function if exists ai_claim_tasks(int);
drop function if exists ai_decide_action(uuid, boolean, text);
drop function if exists ai_decide_task(uuid, boolean, text, text);
drop function if exists ai_set_paused(uuid, boolean, text, text);
drop function if exists ai_ensure_agents(uuid);
drop function if exists ai_external_audit();
drop function if exists ai_external_guard();
drop function if exists ai_audit_immutable();
drop function if exists ai_tasks_audit();
drop function if exists ai_tasks_guard();
drop function if exists ai_tasks_set_code();
drop function if exists _ai_log(uuid, uuid, text, text, jsonb);
drop function if exists _ai_paused(uuid);
drop function if exists ai_can_manage(uuid);
drop type if exists ai_priority;
drop type if exists ai_task_status;
