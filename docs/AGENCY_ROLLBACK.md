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
- Prod'da `0040` raqami `0023–0026` (moliya tarmog'i) dan oldin qo'llangan — 5-bo'limga qarang.

## 5. Migratsiyalar ketma-ketligi rejasi (moliya tarmog'i bilan)

**Holat.** Prod tarixida: `0001…0022`, keyin `0040_ai_agency`, `0041_ai_agency_search_path`.
Moliya tarmog'idagi `0023_finance_ledger`, `0024_factory_scorecard`, `0025_role_enums`, `0026_logistics_roles`
hali qo'llanmagan. Prod tarixidagi versiyalar raqam emas, vaqt belgisi (`20261221012802` kabi) —
ular MCP/SQL Editor orqali qo'llangan. Shuning uchun `supabase db push` bu loyihada umuman ishlatilmaydi
(lokal `0001` va masofaviy `2026…` versiyalar baribir mos kelmaydi) — bu yangi muammo emas.

**Tekshirildi (2026-12-21, lokal Postgres + alohida Supabase sandbox):**
- Aynan prod tartibi: `0001–0022 → 0040 → 0041 → 0023 → 0024 → 0025 → 0026` — hammasi qo'llandi,
  CRM + moliya + agentlik sinovlari: **142 OK, 0 xato**.
- Fayl tartibi (`0001…0026 → 0040 → 0041`, toza o'rnatish) — ham 28/28 qo'llandi, e2e 58/58.
- `0023–0026` `has_perm`, `team.manage`, `ai_*` obyektlarga tegmaydi; agentlik ruxsatlari o'zgarmaydi.
- Moliya `payments` jadvalini o'zgartirmaydi (faqat `account_id`, `category_id` ustun qo'shadi) —
  agentlik kassa hisobi moliya `cash_flow` bilan so'mma-so'm mos.

**Xavfsiz tartib (moliya tarmog'i chiqqanda, Boss ruxsati bilan):**
1. Supabase → Backups: oxirgi zaxira borligini tasdiqlang (yoki PITR nuqtasini yozib oling).
2. Fayllarni **qayta raqamlamang** — `0040/0041` prod tarixida shu nom bilan turibdi; nomni o'zgartirish tarixni buzadi.
3. `0023 → 0024 → 0025 → 0026` ni **bittadan**, shu tartibda MCP `apply_migration` yoki SQL Editor orqali qo'llang.
   Har biridan keyin: `select count(*) from ai_agents;` (7 × kompaniya) va CRM `/pul`, `/dashboard` ochilishini tekshiring.
4. Xato bo'lsa — o'sha migratsiya tranzaksiyada qaytadi; keyingisiga o'tmang, zaxiradan tiklash shart emas.
5. Repo'da yozib qo'yish: README'da "migratsiyalar raqam tartibida emas, prod tarixi bo'yicha qo'llangan" eslatmasi.

**Eslatma:** prod tarixidagi nomlar repo bilan farq qiladi (`0017_security_tighten` ↔ repo `0018_security_tighten`,
`0018_customer_360` ↔ `0019_customer_360`). Bu agentlikdan oldin bo'lgan; mazmuni repo bilan bir xilligi alohida tekshirilmagan — moliya chiqishidan oldin solishtirish tavsiya etiladi.

## 6. TEST ma'lumotlari bo'yicha ochiq masala (Boss qarori)

Agentlik TEST buyurtmaga bog'langan to'lovlarni hisobga olmaydi. Mavjud CRM `Pul → Kassa` va moliya
`cash_flow` esa ularni hisoblaydi (sandbox: Kassa "Kirim 56 000 000", agentlik "5 000 000" —
farq aynan 50 mln TEST to'lov). Hozir prod'da TEST buyurtmaga to'lov yo'q (0 ta), shuning uchun
raqamlar mos. Taklif: moliya modulida ham TEST to'lovlarni chiqarish yoki alohida belgilash — alohida PR.
