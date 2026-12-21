-- 0041 — AI Agentlik trigger funksiyalariga qat'iy search_path (Supabase advisor: function_search_path_mutable)
alter function ai_tasks_guard() set search_path = public;
alter function ai_audit_immutable() set search_path = public;
alter function ai_external_guard() set search_path = public;
