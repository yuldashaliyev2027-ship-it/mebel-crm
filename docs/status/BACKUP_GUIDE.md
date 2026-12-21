# Production zaxira (backup) — yo'riqnoma

Holat: 🔐 **BLOCKED — secret qo'shilmagan.** Mexanizm tayyor va lokalda sinalgan; prod zaxirasi hali OLINMAGAN.

## Nega bloklangan
- Vercel va repo'da DB paroli / ulanish satri yo'q (`pg_dump` uchun kerak). Parol chatda so'ralmaydi.
- Supabase Free tarifda dashboard'dan avtomatik kunlik backup yuklab olish yo'q; Pro'ga o'tilmaydi (Boss qarori).

## Boss bir marta qiladigan ish (2 daqiqa, sir chatga tushmaydi)
1. Supabase → mebel-crm → **Connect** → *Session pooler* satrini nusxalang (parolni o'zingiz qo'yasiz).
   Parol esda bo'lmasa: Project Settings → Database → *Reset database password* (ilova ta'sirlanmaydi — u API kalitlari bilan ishlaydi).
2. GitHub → `mebel-crm` → Settings → Secrets and variables → Actions → **New repository secret**:
   - `SUPABASE_DB_URL` = 1-banddagi satr
   - `BACKUP_PASSPHRASE` = kamida 16 belgili tasodifiy parol. **Uni parol menejerida alohida saqlang** — usiz zaxirani ochib bo'lmaydi.
3. Ishga tushirish: `ops/db-backup` branchiga push (Claude buni qila oladi) yoki workflow main'ga tushgach Actions → *DB backup* → Run.

## Nima bo'ladi (`.github/workflows/db-backup.yml`)
1. `pg_dump` (PostgreSQL 17 klienti) — `public` + `auth` sxemalari, faqat O'QISH.
2. `gpg --symmetric AES256` bilan shifrlash; sha256 + manifest (jadval → qatorlar soni, shaxsiy ma'lumot yo'q).
3. Vaqtinchalik **alohida** Postgres 17 konteyneriga tiklash va qatorlar sonini manifest bilan solishtirish.
4. Faqat shifrlangan fayl GitHub artifact sifatida 30 kun saqlanadi (repo'ga commit qilinmaydi).
Pullik xizmat yoqilmaydi (GitHub Actions bepul limiti ichida, bir necha daqiqa).

## Qo'lda (lokal) variant
```bash
DB_URL=... BACKUP_PASSPHRASE=... OUT=~/ibrat-backups bash scripts/db/backup.sh
TARGET_DB_URL=<bo'sh test baza> BACKUP_PASSPHRASE=... bash scripts/db/restore.sh ~/ibrat-backups/db-*.dump.gpg
```
Himoyalar: `OUT` repo ichida bo'lsa — to'xtaydi; `TARGET_DB_URL` prod ref'ini o'z ichiga olsa — to'xtaydi;
target bo'sh bo'lmasa — to'xtaydi; noto'g'ri parol — shifr ochilmaydi; xato matnida ulanish satri `<DB_URL>` bilan yashiriladi.

## Sinov natijasi (lokal, 2026-12-21)
| Tekshiruv | Natija |
|---|---|
| backup.sh → AES-256 gpg fayl (`file`: "PGP symmetric key encrypted data - AES with 256-bit key") | PASS |
| restore.sh → bo'sh bazaga, 31 jadval qatorlar soni manifest bilan bir xil | PASS |
| Noto'g'ri parol | rad etildi |
| Prod'ga tiklash urinishi | ⛔ bloklandi (exit 3) |
| Bo'sh bo'lmagan bazaga tiklash | ⛔ bloklandi |
| OUT repo ichida | ⛔ bloklandi |
| To'liq sikl (Supabase konteyneri): backup → restore → 0044 down/up | PASS (`scripts/db/backup-restore-test.sh`) |
