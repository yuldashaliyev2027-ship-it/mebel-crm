# AI Agentlik — production'ga chiqarish, zaxira va rollback rejasi

Bu hujjat PR #1 (`claude/laughing-allen-xeet3o`) ni production'ga chiqarish va
muammo bo'lsa orqaga qaytarish tartibini beradi. Merge va deploy faqat Boss
alohida ruxsat bergandan keyin.

## 0. Hozirgi holat

| Narsa | Holat |
|---|---|
| Production kodi | `main` → `7fc0eaa` (agentliksiz) |
| Production baza | `0040_ai_agency` + `0041_ai_agency_search_path` **allaqachon qo'llangan** (faqat yangi `ai_*` jadvallar; CRM jadvallariga tegilmagan). Kod deploy bo'lmaguncha ular ishlatilmaydi. |
| Google Sheets | Asl jadval o'zgarmagan 5 varaq + 19 yangi varaq. Zaxira nusxa: `1JnPzl7Yc82NfXtx0fP8HDPADc2mckowxHMrjdLkSdN8` |
| Parallel moliya tarmog'i | `ibrat-os/faza-3-moliya` bilan sinov-merge: konflikt yo'q, 143 SQL sinov OK |

## 1. Chiqarishdan oldin (Boss / texnik)

1. **Baza zaxirasi.** Supabase Dashboard → Database → Backups: oxirgi kunlik zaxira borligini tekshiring.
   Qo'shimcha qo'lda zaxira (ixtiyoriy):
   ```bash
   pg_dump "$PROD_DB_URL" --schema=public --data-only -t 'ai_*' > ai_backup_$(date +%F).sql
   ```
2. **Env o'zgaruvchilar (Vercel → Settings → Environment Variables, Production).** Allaqachon bor:
   `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`,
   `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET`, `CRON_SECRET`.
   Ixtiyoriy (hozircha qo'ymang — pul sarflaydi): `AI_LLM_ENABLED`, `ANTHROPIC_API_KEY`, `AI_LLM_MONTHLY_USD`.
3. **Preview'da sinash uchun:** Preview muhitida `SUPABASE_SERVICE_ROLE_KEY` yo'q — shuning uchun
   preview'da topshiriq yaratish ishlamaydi. Sinash kerak bo'lsa, kalitni faqat *Preview* uchun qo'shing
   (preview prod bazaga ulangan — test topshiriqlarni "Test" belgisi bilan bering).

## 2. Chiqarish

1. PR #1 ni `main` ga merge (squash yoki merge commit).
2. Vercel avtomatik production deploy qiladi. Holatni kuting: `READY`.
3. Tekshiruv (5 daqiqa):
   - `/agentlik` ochiladi, 7 agent ko'rinadi, KPI plitkalari haqiqiy CRM raqamlari;
   - "Tahlil / KPI" turida **Test** topshiriq bering → `DONE`, natijada lidlar soni;
   - Telegram: botga `/agents` → javob keladi;
   - Mavjud CRM sahifalari (`/lidlar`, `/buyurtmalar`, `/pul`) odatdagidek.
4. Yangi cron: `vercel.json` da `/api/cron/agency?kind=evening` (har kuni 18:00 Toshkent) — deploydan keyin
   Vercel → Settings → Cron Jobs da ko'rinadi.

## 3. Rollback (muammo bo'lsa)

Darajalar — eng yengildan:

| # | Holat | Amal | Vaqt |
|---|---|---|---|
| A | Agentlar noto'g'ri ishlayapti | Web: `/agentlik` → **⛔ Favqulodda to'xtatish** yoki Telegram `/stop`. Hech bir topshiriq/tashqi amal bajarilmaydi. | 5 soniya |
| B | Agentlik sahifasi CRM'ni buzdi | Vercel → Deployments → oldingi production (`7fc0eaa`) → **Instant Rollback**. Baza o'zgarmaydi. | 1 daqiqa |
| C | Kodni butunlay olib tashlash | `git revert -m 1 <merge-commit>` → push → yangi deploy. | 5 daqiqa |
| D | Bazadan ham olib tashlash | Avval zaxira (1-bo'lim), keyin `supabase/rollback/0040_down.sql` ni SQL Editor'da ishga tushiring. Faqat `ai_*` obyektlar o'chadi; CRM ma'lumotlari tegilmaydi. `supabase_migrations.schema_migrations` dan `0040`, `0041` yozuvlarini o'chiring. | 5 daqiqa |
| E | Google Sheets | Yangi 19 varaqni o'chirish yoki zaxira nusxadan (`1JnPzl7Y…`) tiklash. Asl 5 varaq o'zgartirilmagan. | 5 daqiqa |

D bosqich qaytarib bo'lmaydigan (agentlik tarixi o'chadi) — faqat Boss qarori bilan.

## 4. Ma'lum cheklovlar

- 5 ta agent (Content, Copywriter, SMM, SEO, Targetolog) LLM yoqilmaguncha matn yozmaydi — `BLOCKED` + tayyor prompt paketi beradi.
- Meta Ads, Google Ads, GA4, Search Console ulanmagan → CPL/CAC/ROAS "Ulanmagan" deb ko'rsatiladi (soxta raqam yo'q).
- Prod'da `0040` raqami `0023–0026` (moliya tarmog'i) dan oldin qo'llangan. MCP/SQL Editor orqali muammo emas,
  lekin `supabase db push` tartibni buzilgan deb ko'rishi mumkin — moliya migratsiyalarini ham SQL Editor/MCP orqali qo'llang.
