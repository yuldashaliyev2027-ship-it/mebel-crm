#!/usr/bin/env bash
# Lokal test: toza bazaga stub + barcha migratsiyalar + SQL testlar.
# Ishlatish: PGHOST=... PGPORT=... PGUSER=postgres bash supabase/tests/run_local.sh
#
# Qoidalar (QA audit P2-03):
#  - har bir psql ON_ERROR_STOP=1 bilan, chiqish kodi tekshiriladi (|| true yo'q);
#  - natijada "XATO" yoki "ERROR" bo'lsa — test FAIL;
#  - avval salbiy nazorat (_negative_control.sql) ishlaydi: u ATAYIN yiqilishi kerak,
#    yiqilmasa runner o'zi buzuq deb hisoblanadi va FAIL qaytaradi;
#  - oxirida PASS/FAIL soni, birorta FAIL bo'lsa exit 1.
set -euo pipefail
cd "$(dirname "$0")/../.."
DB=${TEST_DB:-crm_test}
LOG=$(mktemp -d)
trap 'rm -rf "$LOG"' EXIT

dropdb --if-exists "$DB" && createdb "$DB"
psql -q -X -d "$DB" -v ON_ERROR_STOP=1 -f supabase/tests/_bootstrap.sql >/dev/null
# MIGRATION_ORDER="0001_init 0002_leads ..." — production tartibini simulyatsiya qilish uchun
# (bo'sh bo'lsa: fayl nomi tartibi). POST_MIGRATION_SQL — migratsiyalardan keyingi SQL.
if [[ -n "${MIGRATION_ORDER:-}" ]]; then
  migs=(); for m in $MIGRATION_ORDER; do migs+=("supabase/migrations/${m%.sql}.sql"); done
else
  migs=(supabase/migrations/*.sql)
fi
for f in "${migs[@]}"; do
  case "$f" in *_down.sql) continue ;; esac
  [[ -f "$f" ]] || { echo "MIGRATSIYA YO'Q: $f"; exit 1; }
  # pg_net lokalda yo'q — stub bootstrap'da
  if ! sed 's/^create extension if not exists pg_net;//' "$f" | psql -q -X -d "$DB" -v ON_ERROR_STOP=1 >"$LOG/mig.out" 2>&1; then
    echo "MIGRATSIYA XATO: $f"; cat "$LOG/mig.out"; exit 1
  fi
done
if [[ -n "${POST_MIGRATION_SQL:-}" ]]; then
  psql -q -X -d "$DB" -v ON_ERROR_STOP=1 -c "$POST_MIGRATION_SQL" || { echo "POST_MIGRATION_SQL XATO"; exit 1; }
fi
echo "Migratsiyalar: OK (${#migs[@]} fayl)"

# 1) Salbiy nazorat — runner xatoni ko'ra olishini isbotlaydi
run_one() { # $1 = fayl; natija: $LOG/out, qaytish kodi = psql kodi
  set +e
  psql -X -d "$DB" -v ON_ERROR_STOP=1 -f "$1" >"$LOG/out" 2>&1
  local rc=$?
  set -e
  return $rc
}
if run_one supabase/tests/_negative_control.sql && ! grep -qE "XATO|ERROR" "$LOG/out"; then
  echo "RUNNER BUZUQ: salbiy nazorat o'tib ketdi"; exit 1
fi
echo "Salbiy nazorat: kutilganidek FAIL (runner ishonchli)"

# 2) Testlar: avval tarixiy tartib (testlar umumiy bazada ketma-ket ishlaydi),
#    keyin ro'yxatda yo'q har qanday *_test.sql — hech biri o'tkazib yuborilmaydi
ORDER="rls leads orders production money telegram finance customer360 funnel stock ledger factory logistics agency agency_hardening test_isolation ${EXTRA_TESTS:-}"
tests=()
for t in $ORDER; do [[ -f "supabase/tests/${t}_test.sql" ]] && tests+=("supabase/tests/${t}_test.sql"); done
for f in supabase/tests/*_test.sql; do
  [[ " ${tests[*]} " == *" $f "* ]] || tests+=("$f")
done

pass=0; fail=0; oks=0; failed=()
for f in "${tests[@]}"; do
  name=$(basename "$f" _test.sql)
  rc=0; run_one "$f" || rc=$?
  n_ok=$(grep -c "OK" "$LOG/out" || true)
  if [[ $rc -ne 0 ]] || grep -qE "XATO|ERROR|^psql:.*error" "$LOG/out"; then
    fail=$((fail + 1)); failed+=("$name")
    echo "=== $name: FAIL (psql exit $rc) ==="
    grep -E "XATO|ERROR|error|CONTEXT|LINE" "$LOG/out" | head -20 || true
  else
    pass=$((pass + 1)); oks=$((oks + n_ok))
    echo "=== $name: PASS ($n_ok OK) ==="
    if [[ -n "${VERBOSE:-}" ]]; then grep -E "NOTICE" "$LOG/out" || true; fi
  fi
done
echo "JAMI: $pass fayl PASS, $fail fayl FAIL, $oks OK tekshiruv"
if [[ $fail -gt 0 ]]; then echo "FAIL: ${failed[*]}"; exit 1; fi
