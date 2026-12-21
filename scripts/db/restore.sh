#!/usr/bin/env bash
# Shifrlangan zaxirani ALOHIDA bazaga tiklash va manifest bilan solishtirish.
# ⛔ Production bazaga tiklash TAQIQLANGAN: TARGET_DB_URL prod loyiha ref'ini o'z ichiga olsa — to'xtaydi.
#
# Env: TARGET_DB_URL (bo'sh/yangi baza), BACKUP_PASSPHRASE. Argument: <fayl.dump.gpg>
set -euo pipefail
set +x
F="${1:?Ishlatish: restore.sh <db-....dump.gpg>}"
: "${TARGET_DB_URL:?TARGET_DB_URL yo'q}"
: "${BACKUP_PASSPHRASE:?BACKUP_PASSPHRASE yo'q}"
PROD_REF="${PROD_REF:-eqazayzvoeehvbyqogwz}"
case "$TARGET_DB_URL" in *"$PROD_REF"*) echo "⛔ TARGET production bazaga o'xshaydi — tiklash taqiqlangan"; exit 3 ;; esac
SHA="${F%.dump.gpg}.sha256"
if [[ -f "$SHA" ]]; then (cd "$(dirname "$F")" && sha256sum -c --quiet "$(basename "$SHA")") && echo "== sha256: OK"; fi
TMP=$(mktemp -d); trap 'rm -rf "$TMP"' EXIT
umask 077
gpg --batch --quiet --pinentry-mode loopback --passphrase-fd 3 -d -o "$TMP/db.dump" "$F" 3<<<"$BACKUP_PASSPHRASE"
echo "== Shifr ochildi"

# Faqat BO'SH bazaga tiklanadi (mavjud ma'lumot ustiga yozilmaydi)
n=$(psql -d "$TARGET_DB_URL" -XAtq -c "select count(*) from pg_tables where schemaname in ('public','auth')")
[[ "$n" == "0" ]] || { echo "⛔ TARGET bo'sh emas ($n jadval public/auth'da) — tiklash to'xtatildi"; exit 3; }
# Oddiy Postgres'da Supabase muhitini tayyorlash (rollar, extensions sxemasi) — idempotent
psql -d "$TARGET_DB_URL" -XAtq -v ON_ERROR_STOP=1 <<'SQL'
do $$ begin
  if not exists (select 1 from pg_roles where rolname='anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname='service_role') then create role service_role nologin bypassrls; end if;
end $$;
drop schema if exists public cascade;
drop schema if exists auth cascade;
create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;
create extension if not exists "uuid-ossp" with schema extensions;
create extension if not exists pg_trgm with schema extensions;
SQL
pg_restore -d "$TARGET_DB_URL" --no-owner --no-privileges --exit-on-error "$TMP/db.dump" 2> "$TMP/err" \
  || { sed -E 's#postgres(ql)?://[^ ]+#<DB_URL>#g' "$TMP/err" | tail -20; exit 1; }
echo "== pg_restore: OK"

M="${F%.dump.gpg}.manifest"
if [[ -f "$M" ]]; then
  psql -d "$TARGET_DB_URL" -XAtq > "$TMP/now" <<'SQL'
select format('%s.%s %s', schemaname, relname,
  (xpath('/row/c/text()', query_to_xml(format('select count(*) as c from %I.%I', schemaname, relname), false, true, '')))[1]::text)
from pg_stat_user_tables where schemaname in ('public') order by 1;
SQL
  if diff -u "$M" "$TMP/now"; then echo "== Manifest: $(wc -l < "$M") jadval, qatorlar soni bir xil — PASS"; else echo "== Manifest: FARQ BOR — FAIL"; exit 1; fi
fi
