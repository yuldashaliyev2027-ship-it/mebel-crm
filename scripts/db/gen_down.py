#!/usr/bin/env python3
"""0042/0043 uchun rollback (down) skriptlarini generatsiya qiladi.

Oldingi funksiya ta'riflari qo'lda ko'chirilmaydi — avvalgi migratsiyalardan (va moliya
tarmog'idan, agar mavjud bo'lsa) avtomatik olinadi. Ishlatish (repo ildizidan):

    python3 scripts/db/gen_down.py

Natija: supabase/rollback/0042_down.sql, supabase/rollback/0043_down.sql
"""
import re
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
MIG = ROOT / "supabase" / "migrations"
FIN_REF = "origin/ibrat-os/faza-3-moliya"


def read(name: str) -> str:
    return (MIG / name).read_text()


def fin_0023() -> str:
    p = MIG / "0023_finance_ledger.sql"
    if p.exists():
        return p.read_text()
    return subprocess.run(["git", "show", f"{FIN_REF}:supabase/migrations/0023_finance_ledger.sql"],
                          cwd=ROOT, check=True, capture_output=True, text=True).stdout


def extract(src: str, fn: str) -> str:
    """`create or replace function fn(` dan to'liq ta'rif oxirigacha (dollar-quote balansi bilan). Oxirgisi olinadi."""
    starts = [m.start() for m in re.finditer(rf"create or replace function {re.escape(fn)}\(", src)]
    if not starts:
        raise SystemExit(f"{fn}: ta'rif topilmadi")
    s = starts[-1]
    tag_m = re.compile(r"\$[A-Za-z_]*\$").search(src, s)
    tag = tag_m.group(0)
    body_end = src.index(tag, tag_m.end())  # yopuvchi teg
    end = src.index(";", body_end + len(tag))
    return src[s:end + 1]


def last_def(fn: str, files: list[str]) -> str:
    for f in reversed(files):
        txt = read(f)
        if re.search(rf"create or replace function {re.escape(fn)}\(", txt):
            return extract(txt, fn)
    raise SystemExit(f"{fn}: {files} ichida yo'q")


HEADER = """-- AVTOMATIK GENERATSIYA: scripts/db/gen_down.py — qo'lda tahrirlamang.
-- Faqat Boss tasdig'i bilan, oldindan pg_dump zaxira olingandan keyin ishlatiladi (docs/audit/ROLLBACK_PLAN.md).
"""


def down_0043() -> str:
    old = {fn: last_def(fn, ["0040_ai_agency.sql"]) for fn in
           ["ai_claim_tasks", "ai_finish_task", "ai_review_task", "ai_tasks_guard", "ai_tasks_set_code"]}
    return HEADER + f"""-- 0043_agency_hardening → 0040/0041 holatiga qaytarish.
-- Eslatma: enum qiymati CANCELLED Postgres'da o'chirilmaydi — CANCELLED topshiriqlar FAILED ga o'tkaziladi.
begin;

-- 0. Eski noyoblik (company_id, idempotency_key) qaytishi mumkinmi? TEST va real kalit to'qnashsa — to'xtaymiz.
do $$ begin
  if exists (select 1 from ai_tasks where idempotency_key is not null
             group by company_id, idempotency_key having count(*) > 1) then
    raise exception 'ROLLBACK TO''XTATILDI: TEST/real yoki muhitlar bo''yicha takroriy idempotency_key bor — avval qo''lda hal qiling';
  end if;
end $$;

-- 1. Yangi triggerlar va funksiyalar
drop trigger if exists ai_tasks_a_inherit_ctx on ai_tasks;
drop trigger if exists ai_audit_inherit_test on ai_audit_log;
drop trigger if exists ai_errors_inherit_test on ai_errors;
drop trigger if exists ai_external_inherit_test on ai_external_actions;
drop function if exists ai_tasks_inherit_ctx();
drop function if exists ai_inherit_task_test();
drop function if exists ai_agent_runtime(uuid);
drop function if exists ai_usage_summary(uuid, timestamptz);
drop function if exists ai_cancel_task(uuid, text, text);
drop function if exists ai_create_plan(uuid, text, boolean, text, jsonb, jsonb);
drop function if exists ai_claim_tasks(int, int, text);
drop function if exists ai_finish_task(uuid, boolean, jsonb, text, boolean, text, uuid, text);
drop function if exists ai_review_task(uuid, boolean, text, boolean);

-- 2. CANCELLED → FAILED (enum qiymati qoladi, ishlatilmaydi). Guard trigger vaqtincha o'chiriladi.
alter table ai_tasks disable trigger user;
update ai_tasks set status = 'FAILED', error_log = coalesce(error_log || E'\\n', '') || 'Rollback 0043: CANCELLED → FAILED'
where status::text = 'CANCELLED';
alter table ai_tasks enable trigger user;

-- 3. Eski ta'riflar (0040 + 0041 search_path)
{old['ai_tasks_guard']}
alter function ai_tasks_guard() set search_path = public;

{old['ai_tasks_set_code']}

{old['ai_claim_tasks']}

{old['ai_finish_task']}

{old['ai_review_task']}

revoke all on function ai_claim_tasks(int), ai_finish_task(uuid, boolean, jsonb, text, boolean, text),
  ai_review_task(uuid, boolean, text) from public, anon, authenticated;
grant execute on function ai_claim_tasks(int), ai_finish_task(uuid, boolean, jsonb, text, boolean, text),
  ai_review_task(uuid, boolean, text) to service_role;

-- 4. Indekslar va ustunlar
drop index if exists ai_tasks_idem_scope_uidx;
drop index if exists ai_tasks_lease_idx;
alter table ai_tasks add constraint ai_tasks_company_id_idempotency_key_key unique (company_id, idempotency_key);
alter table ai_tasks drop column if exists environment, drop column if exists lease_id, drop column if exists error_kind,
  drop column if exists dead_letter_at, drop column if exists source_request;
alter table ai_audit_log drop column if exists is_test;
alter table ai_errors drop column if exists is_test;
alter table ai_external_actions drop column if exists is_test;

commit;
"""


def guarded(fn_def: str, regproc: str) -> str:
    """Moliya funksiyasi faqat mavjud bo'lsa tiklanadi (moliya moduli qo'llanmagan bazada yangidan yaratilmaydi)."""
    assert "$rb$" not in fn_def
    return (f"do $rb$ begin\n  if to_regprocedure('{regproc}') is not null then\n    execute $fn${fn_def}$fn$;\n"
            f"  end if;\nend $rb$;")


def down_0042() -> str:
    fin = fin_0023()
    return HEADER + f"""-- 0042_test_isolation_finance → oldingi holat. DIQQAT: bu P0-01/P0-02 tuzatishlarini ham bekor qiladi
-- (TEST to'lovlar yana real hisobotga kiradi). Faqat ilova kodi ham oldingi versiyaga qaytarilganda.
begin;

-- 0. payments.is_test qiymatlari zaxiraga (qayta qo'llashda tiklash uchun)
create table if not exists _rollback_0042_payments_is_test as
  select id, is_test, now() as saved_at from payments where is_test;

-- 1. Yangi triggerlar va funksiyalar
drop trigger if exists payments_test_context on payments;
drop trigger if exists orders_test_context on orders;
drop trigger if exists orders_test_cascade on orders;
drop trigger if exists leads_test_link_guard on leads;
drop function if exists payments_test_context();
drop function if exists orders_test_context();
drop function if exists orders_test_cascade();
drop function if exists leads_test_link_guard();
drop function if exists cash_totals(uuid, date, date, boolean);
drop function if exists crm_period_metrics(uuid, date, date, boolean);
drop function if exists _fin_test_isolation_patch();
drop function if exists _period_bounds(date, date);

-- 2. Oldingi ta'riflar
{last_def('win_lead', ['0002_leads.sql'])}

{last_def('leads_link_customer', ['0019_customer_360.sql'])}

{last_def('report_month', ['0006_telegram_reports.sql', '0021_funnel_lifecycle.sql'])}

{last_def('dashboard_data', ['0011_dashboard.sql', '0017_finance_integrity.sql', '0021_funnel_lifecycle.sql'])}

-- Moliya moduli (0023) bo'lsa — uning asl funksiyalari
{guarded(extract(fin, 'account_balances'), 'public.account_balances(uuid,date)')}
{guarded(extract(fin, 'cash_flow'), 'public.cash_flow(uuid,date,date)')}
{guarded(extract(fin, 'profit_loss'), 'public.profit_loss(uuid,date,date)')}
{guarded(extract(fin, 'budget_vs_actual'), 'public.budget_vs_actual(uuid,date)')}

-- 3. Ustun va indeks
drop index if exists payments_company_test_paid_idx;
alter table payments drop column if exists is_test;

commit;
"""


if __name__ == "__main__":
    out = ROOT / "supabase" / "rollback"
    (out / "0043_down.sql").write_text(down_0043())
    (out / "0042_down.sql").write_text(down_0042())
    print("OK: supabase/rollback/0042_down.sql, 0043_down.sql")
