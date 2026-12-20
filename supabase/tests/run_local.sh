#!/usr/bin/env bash
# Lokal test: toza bazaga stub + barcha migratsiyalar + SQL testlar.
# Ishlatish: PGHOST=... PGPORT=... PGUSER=postgres bash supabase/tests/run_local.sh
set -euo pipefail
cd "$(dirname "$0")/../.."
DB=${TEST_DB:-crm_test}
dropdb --if-exists "$DB" && createdb "$DB"
psql -q -d "$DB" -v ON_ERROR_STOP=1 -f supabase/tests/_bootstrap.sql
for f in supabase/migrations/*.sql; do
  # pg_net lokalda yo'q — stub bootstrap'da
  sed 's/^create extension if not exists pg_net;//' "$f" | psql -q -d "$DB" -v ON_ERROR_STOP=1 >/dev/null || { echo "MIGRATSIYA XATO: $f"; exit 1; }
done
echo "Migratsiyalar: OK"
for t in rls leads orders production money telegram finance customer360 funnel stock ledger factory logistics ${EXTRA_TESTS:-}; do
  echo "=== $t ==="
  psql -d "$DB" -v ON_ERROR_STOP=1 -f "supabase/tests/${t}_test.sql" 2>&1 | grep -E "NOTICE|XATO|ERROR|FAIL|OK" || true
done
