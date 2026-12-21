#!/usr/bin/env bash
# Zaxira → yangi izolyatsiyalangan bazaga tiklash → jadval/son/checksum solishtirish → rollback (down) → qayta qo'llash.
# FAQAT lokal Supabase konteyneri (supabase start). Production'ga hech qachon ulanmaydi.
# Ishlatish: CONTAINER=supabase_db_sbx OUT=/tmp/x bash scripts/db/backup-restore-test.sh
set -euo pipefail
C="${CONTAINER:-supabase_db_sbx}"
OUT="${OUT:-./backup-test-out}"
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
mkdir -p "$OUT"
psqlc() { docker exec -i "$C" psql -U postgres -v ON_ERROR_STOP=1 -Atq "$@"; }
docker exec "$C" true || { echo "Konteyner yo'q: $C"; exit 2; }

# Har bir public jadval: qatorlar soni + md5(barcha qatorlar, tartiblangan)
CHECKSUM_SQL=$(cat <<'SQL'
do $$ declare r record; n bigint; h text; begin
  create temp table _cs (t text, n bigint, h text);
  for r in select tablename from pg_tables where schemaname = 'public' and tablename not like '\_rollback%' order by 1 loop
    execute format('select count(*), coalesce(md5(string_agg(x::text, ''|'' order by x::text)), ''-'') from public.%I x', r.tablename) into n, h;
    insert into _cs values (r.tablename, n, h);
  end loop;
end $$;
select t || ' ' || n || ' ' || h from _cs order by t;
SQL
)
cs() { echo "$CHECKSUM_SQL" | psqlc -d "$1"; }

echo "== 1. Zaxira (pg_dump, public + auth sxemalari)"
docker exec "$C" pg_dump -U postgres -d postgres -Fc --schema=public --schema=auth --no-owner --no-privileges -f /tmp/backup.dump
docker cp "$C:/tmp/backup.dump" "$OUT/backup.dump"
ls -l "$OUT/backup.dump"
cs postgres > "$OUT/source.txt"

echo "== 2. Yangi izolyatsiyalangan baza: restore_check"
psqlc -d postgres -c "drop database if exists restore_check" -c "create database restore_check"
# auth sxemasi va kengaytmalar Supabase'da oldindan bor — tozalab, zaxiradan tiklaymiz
psqlc -d restore_check -c "drop schema if exists auth cascade" -c "drop schema if exists public cascade" \
  -c "create schema if not exists extensions" -c "create extension if not exists pgcrypto with schema extensions" \
  -c "create extension if not exists \"uuid-ossp\" with schema extensions" -c "create extension if not exists pg_trgm with schema extensions"
docker exec "$C" pg_restore -U postgres -d restore_check --no-owner --no-privileges --exit-on-error /tmp/backup.dump
# Huquqlar (no-privileges bilan tiklangan) — RLS sinovi uchun Supabase standart grantlari
psqlc -d restore_check -c "grant usage on schema public to anon, authenticated, service_role" \
  -c "grant all on all tables in schema public to authenticated, service_role" \
  -c "grant all on all sequences in schema public to authenticated, service_role" \
  -c "grant execute on all functions in schema public to authenticated, service_role"
cs restore_check > "$OUT/restored.txt"
if diff -u "$OUT/source.txt" "$OUT/restored.txt" > "$OUT/restore.diff"; then
  echo "PASS: $(wc -l < "$OUT/source.txt") jadval — son va checksum bir xil"
else
  echo "FAIL: farq bor ($OUT/restore.diff)"; exit 1
fi
psqlc -d restore_check -c "select 'FK buzilishi: ' || count(*) from orders o left join customers c on c.id = o.customer_id where c.id is null"

echo "== 3. Rollback (0046_down, 0045_down, 0044_down, 0043_down, 0042_down) — tiklangan nusxada"
echo "   content_items (0045) qatorlari: $(psqlc -d restore_check -c "select count(*) from content_items") — 0045_down ularni yo'qotadi (yo'riqnomada ogohlantirilgan)"
CRM="companies customers leads orders order_items products members"
crm_cs() { for t in $CRM; do echo "$t $(psqlc -d restore_check -c "select count(*) || ' ' || coalesce(md5(string_agg(x::text, '|' order by x::text)), '-') from public.$t x")"; done; }
pay_cs() { psqlc -d restore_check -c "select count(*) || ' ' || md5(string_agg(id || ':' || amount || ':' || direction || ':' || kind, '|' order by id)) from payments"; }
crm_cs > "$OUT/crm_before.txt"; pay_cs > "$OUT/pay_before.txt"
for m in 0046 0045; do docker cp "$ROOT/supabase/rollback/${m}_down.sql" "$C:/tmp/${m}_down.sql"; psqlc -d restore_check -f "/tmp/${m}_down.sql" > /dev/null; done
docker cp "$ROOT/supabase/rollback/0044_down.sql" "$C:/tmp/0044_down.sql"
docker cp "$ROOT/supabase/rollback/0043_down.sql" "$C:/tmp/0043_down.sql"
docker cp "$ROOT/supabase/rollback/0042_down.sql" "$C:/tmp/0042_down.sql"
psqlc -d restore_check -f /tmp/0044_down.sql > /dev/null
psqlc -d restore_check -f /tmp/0043_down.sql > /dev/null
psqlc -d restore_check -f /tmp/0042_down.sql > /dev/null
crm_cs > "$OUT/crm_after_down.txt"; pay_cs > "$OUT/pay_after_down.txt"
diff -u "$OUT/crm_before.txt" "$OUT/crm_after_down.txt" && echo "PASS: rollback CRM jadvallarini o'zgartirmadi"
diff -u "$OUT/pay_before.txt" "$OUT/pay_after_down.txt" && echo "PASS: rollback to'lovlarni o'zgartirmadi (faqat is_test ustuni zaxiraga olindi)"
psqlc -d restore_check -c "select 'payments.is_test ustuni: ' || count(*) from information_schema.columns where table_name='payments' and column_name='is_test'" \
  -c "select 'zaxiralangan TEST to''lovlar: ' || count(*) from _rollback_0042_payments_is_test" \
  -c "select 'ai_tasks.environment ustuni: ' || count(*) from information_schema.columns where table_name='ai_tasks' and column_name='environment'"

echo "== 4. Qayta qo'llash (0042, 0043, 0044) va TEST bayroqlarini tiklash"
docker cp "$ROOT/supabase/migrations/0042_test_isolation_finance.sql" "$C:/tmp/0042.sql"
docker cp "$ROOT/supabase/migrations/0043_agency_hardening.sql" "$C:/tmp/0043.sql"
docker cp "$ROOT/supabase/migrations/0044_debtors_real_only.sql" "$C:/tmp/0044.sql"
psqlc -d restore_check -f /tmp/0042.sql > /dev/null
psqlc -d restore_check -c "alter table payments disable trigger payments_test_context" \
  -c "update payments p set is_test = true from _rollback_0042_payments_is_test b where b.id = p.id" \
  -c "alter table payments enable trigger payments_test_context"
psqlc -d restore_check -f /tmp/0043.sql > /dev/null
psqlc -d restore_check -f /tmp/0044.sql > /dev/null
for f in 0045_content_factory 0046_period_metrics_money_perm; do docker cp "$ROOT/supabase/migrations/$f.sql" "$C:/tmp/$f.sql"; psqlc -d restore_check -f "/tmp/$f.sql" > /dev/null; done
psqlc -d restore_check -c "select '0045 qayta: content_items jadvali ' || count(*) from information_schema.tables where table_name = 'content_items'"
crm_cs > "$OUT/crm_after_up.txt"
diff -u "$OUT/crm_before.txt" "$OUT/crm_after_up.txt" && echo "PASS: qayta qo'llashdan keyin CRM bir xil"
cs restore_check > "$OUT/reapplied.txt"
# activity_log: is_test bayrog'ini tiklash UPDATE'i audit triggerida qayd etiladi (kutilgan, alohida ko'rsatiladi)
echo "activity_log: $(grep '^activity_log ' "$OUT/source.txt" | cut -d' ' -f2) → $(grep '^activity_log ' "$OUT/reapplied.txt" | cut -d' ' -f2) (TEST bayrog'ini tiklash audit yozuvlari)"
if diff <(grep -v '^ai_\|^activity_log \|^content_items ' "$OUT/source.txt") <(grep -v '^ai_\|^_rollback\|^activity_log \|^content_items ' "$OUT/reapplied.txt") > "$OUT/reapply.diff"; then
  echo "PASS: biznes jadvallari (ai_*, content_items va audit jurnalidan tashqari) asl zaxira bilan to'liq bir xil"
else
  echo "FARQ: $OUT/reapply.diff"; cat "$OUT/reapply.diff" | head -20
fi
psqlc -d restore_check -c "select 'Real sof (DEMO, joriy oy): ' || (cash_totals(c.id, date_trunc('month', now() at time zone 'Asia/Tashkent')::date, (now() at time zone 'Asia/Tashkent')::date) ->> 'net') from companies c where c.name = 'Ibrat Mebel (DEMO)'"
psqlc -d postgres -c "drop database restore_check"
echo "== TUGADI"
