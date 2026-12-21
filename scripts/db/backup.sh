#!/usr/bin/env bash
# To'liq DB zaxirasi → shifrlangan fayl (AES-256, gpg symmetric). Hech qanday sir logga chiqmaydi.
#
# Kerakli env (faqat Secrets/env orqali — chatga, kodga, repoga YOZILMAYDI):
#   DB_URL             — postgres ulanish satri (Supabase: Connect → Session pooler)
#   BACKUP_PASSPHRASE  — shifrlash paroli (kamida 16 belgi)
# Ixtiyoriy: OUT (chiqish papkasi; repo ichida bo'lishi TAQIQLANGAN), SCHEMAS (standart: "public auth")
#
# Natija: $OUT/db-<UTC>.dump.gpg + .sha256 + .manifest (jadval nomi va qatorlar soni — shaxsiy ma'lumot yo'q)
set -euo pipefail
set +x
: "${DB_URL:?DB_URL yo'q — BLOCKED: secret qo'shilmagan}"
: "${BACKUP_PASSPHRASE:?BACKUP_PASSPHRASE yo'q — BLOCKED: secret qo'shilmagan}"
[[ ${#BACKUP_PASSPHRASE} -ge 16 ]] || { echo "BACKUP_PASSPHRASE kamida 16 belgi bo'lsin"; exit 2; }
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
OUT="${OUT:-$HOME/ibrat-backups}"
mkdir -p "$OUT"
OUT="$(cd "$OUT" && pwd)"
case "$OUT/" in "$ROOT"/*) echo "OUT repo ichida bo'lishi mumkin emas (backup commit qilinmasin)"; exit 2 ;; esac
umask 077
TS=$(date -u +%Y%m%dT%H%M%SZ)
BASE="$OUT/db-$TS"
TMP=$(mktemp -d); trap 'rm -rf "$TMP"' EXIT

args=(); for s in ${SCHEMAS:-public auth}; do args+=(--schema="$s"); done
echo "== pg_dump ($(pg_dump --version | awk '{print $3}'), sxemalar: ${SCHEMAS:-public auth})"
pg_dump -d "$DB_URL" -Fc --no-owner --no-privileges "${args[@]}" -f "$TMP/db.dump" 2> "$TMP/err" \
  || { sed -E 's#postgres(ql)?://[^ ]+#<DB_URL>#g' "$TMP/err"; exit 1; }

# Manifest: jadval → qatorlar soni (tiklash tekshiruvi uchun)
psql -d "$DB_URL" -XAtq -v ON_ERROR_STOP=1 > "$BASE.manifest" <<'SQL'
select format('%s.%s %s', schemaname, relname,
  (xpath('/row/c/text()', query_to_xml(format('select count(*) as c from %I.%I', schemaname, relname), false, true, '')))[1]::text)
from pg_stat_user_tables where schemaname in ('public') order by 1;
SQL

gpg --batch --yes --quiet --pinentry-mode loopback --passphrase-fd 3 \
    --symmetric --cipher-algo AES256 --compress-algo zlib -o "$BASE.dump.gpg" "$TMP/db.dump" 3<<<"$BACKUP_PASSPHRASE"
(cd "$OUT" && sha256sum "$(basename "$BASE.dump.gpg")" > "$(basename "$BASE").sha256")
echo "== Tayyor: $(basename "$BASE.dump.gpg") ($(du -h "$BASE.dump.gpg" | cut -f1)), jadvallar: $(wc -l < "$BASE.manifest")"
echo "$BASE.dump.gpg"
