#!/usr/bin/env bash
# DEMO bazani tayyorlaydi: sintetik foydalanuvchilar + seed. FAQAT localhost.
# Ishlatish: SUPABASE_URL=http://127.0.0.1:54321 SERVICE_KEY=... DB_URL=postgresql://...@127.0.0.1:54322/postgres bash scripts/demo/setup-local.sh
set -euo pipefail
: "${SUPABASE_URL:?}" "${SERVICE_KEY:?}" "${DB_URL:?}"
case "$SUPABASE_URL" in http://127.0.0.1:*|http://localhost:*) ;; *) echo "RAD ETILDI: faqat lokal Supabase (production URL taqiqlangan)"; exit 2;; esac
case "$DB_URL" in *@127.0.0.1:*|*@localhost:*) ;; *) echo "RAD ETILDI: faqat lokal baza"; exit 2;; esac
mkuser() {
  curl -s --noproxy '*' -X POST "$SUPABASE_URL/auth/v1/admin/users" -H "apikey: $SERVICE_KEY" -H "Authorization: Bearer $SERVICE_KEY" \
    -H 'Content-Type: application/json' -d "{\"email\":\"$1\",\"password\":\"Demo12345!\",\"email_confirm\":true}" \
    | python3 -c 'import sys,json; print(json.load(sys.stdin)["id"])'
}
OWNER=$(mkuser owner@demo.local)
LOADER=$(mkuser kassa@demo.local)
psql "$DB_URL" -v owner="$OWNER" -v loader="$LOADER" -f "$(dirname "$0")/seed.sql"
echo "DEMO login: owner@demo.local / Demo12345!  (yuk sinovi: kassa@demo.local)"
