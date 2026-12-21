# Mebel CRM — MVP (6 hafta)

Buyurtma asosida mebel sotuvchilar uchun CRM: lid → buyurtma → zavod → yetkazish → pul, Telegram bot va hisobotlar bilan.

Buyurtma asosida mebel sotuvchilar uchun CRM. Bu bosqichda: kirish, kompaniya ochish, jamoa, ruxsatlar, harakatlar jurnali va butun MVP uchun ma'lumotlar bazasi.

## Ishga tushirish

1. **Supabase loyiha oching** (supabase.com → New project). Region: Frankfurt (eu-central-1) — O'zbekistonga eng yaqini.
2. **Sxemani qo'llang:** Supabase → SQL Editor → `supabase/migrations/` dagi fayllarni tartib bilan birma-bir ishga tushiring: `0001_init.sql` → `0002_leads.sql` → `0003_orders.sql` → `0004_production.sql` → `0005_money_delivery.sql` → `0006_telegram_reports.sql`. 0003 Storage'da `order-files` bucketini ham yaratadi.
   Supabase CLI bo'lsa: `supabase db push`.
3. **Auth sozlamasi:** Authentication → Providers → Email yoqilgan bo'lsin. Sinov paytida "Confirm email"ni o'chirib qo'yish mumkin.
4. **Kalitlar:** `.env.example` ni `.env.local` ga nusxalab, Settings → API'dagi qiymatlarni yozing.
   `SUPABASE_SERVICE_ROLE_KEY` faqat serverda ishlatiladi — uni hech qachon frontendga yoki GitHub'ga chiqarmang.
5. **O'rnatish va ishga tushirish:**
   ```bash
   npm install
   npm run dev
   ```
   http://localhost:3000 → Ro'yxatdan o'ting → kompaniya oching → Jamoa → Xodim qo'shing.
6. **Vercel'ga chiqarish:** reponi ulang, uchta env o'zgaruvchini Vercel'ga ham qo'shing.

## Nima tayyor

| Qism | Holat |
| --- | --- |
| Ma'lumotlar bazasi (barcha MVP jadvallari) | Tayyor, lokal Postgres'da sinalgan |
| RLS: kompaniyalar ajratilgan, sotuvchi tannarxni ko'rmaydi | Tayyor, sinalgan (`supabase/tests/rls_test.sql`) |
| Kirish / ro'yxatdan o'tish / chiqish | Tayyor |
| Kompaniya ochish (14 kun sinov) | Tayyor |
| Jamoa: qo'shish, lavozim taklifi, ruxsatlar, tahrirlash, o'chirish, parol tiklash | Tayyor |
| Birinchi kirishda parolni almashtirish | Tayyor |
| Harakatlar jurnali (o'chirib bo'lmaydi) | Tayyor |
| Bosh sahifa: yangi lidlar, faol buyurtmalar, kechikishlar, qarz, foyda | Tayyor (ma'lumot kirgach to'ladi) |
| Lidlar: kanban voronka (sudrab o'tkazish), filtrlar, qidiruv | Tayyor (2-hafta) |
| Lid kartasi: tahrirlash, qo'ng'iroq/izoh tarixi, keyingi aloqa sanasi | Tayyor (2-hafta) |
| Dublikat tekshiruvi: raqam boshqa sotuvchida bo'lsa ogohlantiradi | Tayyor, sinalgan |
| Yutildi → mijoz kartasi avtomatik; Yo'qotildi → sabab majburiy | Tayyor, sinalgan |
| Bosh sahifada "Bugun bog'lanish kerak" | Tayyor (2-hafta) |
| Buyurtmalar: ro'yxat, liddan ochish, o'lcham/material/rang, eskiz yuklash | Tayyor (3-hafta) |
| Buyurtma holatlari: qoralama → tasdiqlangan → zavodga yuborildi, bekor qilish | Tayyor, sinalgan |
| Foyda hisobi (faqat tannarx ruxsati borlarga) | Tayyor, sinalgan |
| Zavodlar: ro'yxat, karta, ishdagi buyurtmalar | Tayyor (3-hafta) |
| Mahsulot katalogi: sotuv va zavod narxi, ustama foizi | Tayyor (3-hafta) |
| Ishlab chiqarish doskasi: Navbatda → Zamer → Dizayn → Kesish → Yig'ish → Pardoz → Tayyor | Tayyor (4-hafta) |
| Zavod muddati: yuborilganda avtomatik, kechiksa qizil | Tayyor, sinalgan |
| Buyurtma kartasida bosqichlar tarixi, izoh va rasmlar | Tayyor (4-hafta) |
| Zavod portali: login'siz havola, bosqich va rasm yuborish, narx ko'rinmaydi | Tayyor, sinalgan |
| To'lovlar: avans, qoldiq, qaytarish, zavodga to'lov, xarajat | Tayyor (5-hafta), sinalgan |
| Kassa: davr bo'yicha kirim/chiqim, usul bo'yicha | Tayyor (5-hafta) |
| Qarzdorlar va zavodlarga qarz | Tayyor (5-hafta) |
| Yetkazish: kunlar bo'yicha kalendar, rejalash, haydovchi sahifasi | Tayyor (5-hafta), sinalgan |
| Telegram bot: mijozga holat, bosqich, to'lov cheki; xodimga lid, yetkazish, tayyor buyurtma | Tayyor (6-hafta), sinalgan |
| Ertalabki xulosa (09:00): kechikkan zavodlar, qo'ng'iroqlar, yetkazishlar, qarzlar | Tayyor (6-hafta), sinalgan |
| Oylik hisobot: lid manbalari, yo'qotish sabablari, menejerlar, kassa, foyda, zavodlar | Tayyor (6-hafta), sinalgan |

## Ruxsatlar qanday ishlaydi

- Yangi xodimda **hech qanday ruxsat yo'q**. Lavozim tanlansa, tizim tayyor to'plamni taklif qiladi, egasi "Qo'llash"ni bosadi yoki o'zi belgilaydi.
- Ruxsatlar **ma'lumotlar bazasi darajasida** (RLS) tekshiriladi, faqat UI'da emas. Sotuvchi API orqali so'rasa ham tannarxni ololmaydi.
- Tannarx alohida jadvallarda: `product_costs`, `order_item_costs`. Zavodga to'lovlar ham faqat `costs.view` bilan ko'rinadi.
- `order_finance` ko'rinishi foyda va qarzlarni hisoblaydi; `costs.view` bo'lmasa tannarx va foyda ustunlari bo'sh keladi.

| Lavozim | Taklif qilinadigan ruxsatlar |
| --- | --- |
| Sotuv menejeri | lid yaratish, buyurtma yaratish, to'lovlarni ko'rish va kiritish (faqat o'z lid/buyurtmalari) |
| Buyurtma koordinatori | barcha buyurtmalar, ishlab chiqarish bosqichi, zavodlarni ko'rish, yetkazish |
| Kassir | barcha buyurtmalar, to'lovlarni ko'rish va kiritish |
| Haydovchi | ruxsatsiz — faqat o'ziga biriktirilgan yetkazishlar |

## Tuzilma

```
app/
  kirish/              kirish va ro'yxatdan o'tish
  kompaniya-ochish/    yangi kompaniya
  parol/               vaqtinchalik parolni almashtirish
  (app)/               ichki qism (sidebar bilan)
    page.tsx           bosh sahifa
    lidlar/            voronka, yangi lid, lid kartasi
    buyurtmalar/       ro'yxat, forma, buyurtma kartasi, tahrirlash
    zavodlar/          zavodlar ro'yxati va kartasi
    katalog/           mahsulotlar va narxlar
    ishlab-chiqarish/  bosqichlar doskasi
    pul/               kassa, qarzdorlar, zavodlarga qarz, xarajat
    yetkazish/         kalendar, rejalash, haydovchi
    hisobot/           oylik hisobot
    profil/            profil va Telegram ulash
  api/telegram/        bot webhook va xabar yuboruvchi
  api/cron/daily/      ertalabki xulosa
  zavod/[token]/       zavod portali (login'siz)
    jamoa/             xodimlar va ruxsatlar
    jurnal/            harakatlar jurnali
components/            Sidebar, PermissionPicker
lib/
  orders.ts            buyurtma holatlari va o'tishlar
  telegram.ts          xabar yuborish, navbat, ulash havolalari
  money.ts             to'lov turlari, yetkazish holatlari
  production.ts        ishlab chiqarish bosqichlari va muddat ranglari
  leads.ts             bosqichlar, manbalar, telefon va summa formatlash
  permissions.ts       ruxsatlar va lavozim shablonlari (SQL bilan bir xil)
  session.ts           joriy xodim va kompaniya
  supabase/            server, admin klientlar
supabase/
  migrations/0001_init.sql
  migrations/0002_leads.sql
  migrations/0003_orders.sql
  migrations/0004_production.sql
  migrations/0005_money_delivery.sql
  migrations/0006_telegram_reports.sql
  tests/telegram_test.sql xabarlar va hisobot sinovi
  tests/money_test.sql to'lov va yetkazish sinovi
  tests/production_test.sql ishlab chiqarish va portal sinovi
  tests/orders_test.sql buyurtmalar sinovi
  tests/rls_test.sql   lokal RLS sinovi
  tests/leads_test.sql lidlar sinovi
```

## Lidlar qanday ishlaydi

- Voronka: **Yangi → Bog'lanildi → Taklif berildi → Yutildi / Yo'qotildi**. Kompyuterda kartani sudrab o'tkaziladi, telefonda kartadagi ro'yxatdan tanlanadi.
- Birinchi "Qo'ng'iroq" yozilganda Yangi lid avtomatik "Bog'lanildi"ga o'tadi.
- Bosqich va mas'ul o'zgarishlari tarixga avtomatik yoziladi; soxta yozuv qo'shib bo'lmaydi.
- Sotuvchi faqat o'ziga biriktirilgan lidlarni ko'radi. Lekin raqam kiritganda boshqa sotuvchida borligini ko'radi ("bu raqam Sardorda") — ikki kishi bitta mijozga qo'ng'iroq qilmasin.
- Telefon "90 123 45 67", "+998901234567", "998-90-123-45-67" — hammasi bir xil raqam deb taniladi.
- Yopilgan lidlar doskada 30 kun turadi, keyin faqat qidiruvda chiqadi.

## Buyurtmalar qanday ishlaydi

- Lid kartasida **Buyurtma ochish** → mijoz liddan olinadi, saqlanganda lid avtomatik "Yutildi"ga o'tadi.
- Lidsiz ochilsa, mijoz telefon bo'yicha qidiriladi: bazada bo'lsa o'shanga bog'lanadi, yo'q bo'lsa yaratiladi.
- Mahsulot nomini yozayotganda katalogdan taklif chiqadi; tanlansa sotuv narxi (va ruxsat bo'lsa zavod narxi) o'zi qo'yiladi.
- Raqam avtomatik: `MB-2026-0001`.
- **Sotuvchi zavodni ham, tannarxni ham ko'rmaydi.** U buyurtmani tahrirlasa ham egasi kiritgan tannarx va tanlangan zavod saqlanib qoladi (bazada sinalgan).
- Holatlar qoidasi bazada: bo'sh buyurtmani tasdiqlab bo'lmaydi, zavodsiz zavodga yuborib bo'lmaydi, zavodga yuborilgan buyurtma tarkibini o'zgartirib bo'lmaydi.
- Eskiz va rasmlar Supabase Storage'da yopiq saqlanadi, faqat kompaniya xodimlari 1 soatlik havola orqali ko'radi.

## Ishlab chiqarish va zavod portali

- Buyurtma zavodga yuborilganda **zavod muddati** avtomatik qo'yiladi: bugun + zavodning o'rtacha muddati (kiritilmagan bo'lsa 14 kun). Koordinator uni o'zgartira oladi.
- Doskada kartani sudrab bosqichni o'zgartirasiz. Birinchi bosqich belgilanishi bilan buyurtma "Ishlab chiqarishda"ga, "Tayyor" bilan "Tayyor" holatiga o'tadi. Tayyor buyurtmada nuqson chiqsa, oldingi bosqichga qaytarish mumkin.
- Karta qizil bo'lsa — zavod muddati o'tgan. 3 kundan ko'p bir bosqichda tursa — sariq belgi.
- **Zavod portali:** Zavodlar → zavod kartasi → "Zavod portali" havolasini nusxalab yoki Telegram orqali yuborasiz. Zavod telefonda ochib, bosqichni belgilaydi va rasm yuboradi.
  - Portalda faqat shu zavodga yuborilgan buyurtmalar, o'lcham, material, rang, eskiz ko'rinadi. **Narx va mijoz ismi/telefoni yo'q.**
  - Havola qo'lga tushib qolsa — "Havolani yangilash": eskisi darhol ishlamay qoladi.
  - Portal funksiyalari faqat serverdan (service role) chaqiriladi, brauzerdan to'g'ridan-to'g'ri chaqirib bo'lmaydi.

## Pul va yetkazish

- To'lov buyurtma kartasidan kiritiladi. "Hammasi" tugmasi qolgan qarzni o'zi qo'yadi.
- **Qarzdan ko'p to'lov qabul qilinmaydi** — ortiqcha nol bilan xato yozilsa, baza rad etadi.
- **To'lovni o'chirib bo'lmaydi**, faqat sababi bilan bekor qilinadi. Bekor qilingan to'lov chizilgan holda ko'rinib turadi va hisobga kirmaydi.
- Mebel topshirilib, qarz 0 bo'lsa — buyurtma avtomatik **"Yopildi"**. To'lov keyin bekor qilinsa, qayta "Topshirildi"ga qaytadi.
- Zavodga to'lov va xarajatlarni faqat tannarx ruxsati bor xodim kiritadi va ko'radi.
- Yetkazish faqat **"Tayyor"** buyurtma uchun rejalanadi, bitta buyurtmaga bir vaqtda bitta.
- Haydovchi telefonda o'z ro'yxatini ko'radi: manzil (Yandex xarita), mijoz telefoni, **olinadigan summa**. Pul bo'limiga ruxsati bo'lmasa ham.
  - "Yo'lga chiqdim" → buyurtma "Yo'lda".
  - "Topshirdim" → **rasm majburiy**, olingan naqdni kiritadi; to'lov avtomatik yoziladi.
  - "Topshirilmadi" → sababi majburiy, buyurtma "Tayyor"ga qaytadi.

## Telegram bot

Bitta umumiy bot barcha kompaniyalarga xizmat qiladi. Har mijoz va xodimning shaxsiy ulash havolasi bor.

- **Mijoz:** buyurtma kartasida "Telegram orqali yuborish" → mijoz havolani bosib "Start" bosadi. Keyin unga avtomatik keladi: buyurtma qabul qilindi, zavodga yuborildi, bosqichlar (kesish, yig'ish...), tayyor, yo'lda, topshirildi, har to'lovdan keyin chek va qoldiq. "📦 Buyurtmalarim" tugmasi — hamma buyurtmalari holati.
- **Xodim:** Profil (sidebar pastida ismingiz) → "Telegram'ga ulash". Keladi: sizga biriktirilgan yangi lid, haydovchiga yangi yetkazish, tayyor buyurtma (yetkazishni rejalovchilarga), har kuni 09:00 da xulosa.
- Xabarlar avval bazadagi navbatga yoziladi, keyin yuboriladi. Telegram ishlamay qolsa ham yo'qolmaydi — 5 martagacha qayta uriniladi.

## Hisobot

Hisobot bo'limi (`reports.view` ruxsati, egasida bor) oy bo'yicha ko'rsatadi:
- qaysi manbadan (Instagram, Telegram, TikTok...) nechta lid kelib, nechtasi sotuvga aylangani — reklama pulini qayerga tikishni shu ko'rsatadi;
- nega sotuv yo'qolgani;
- menejerlar bo'yicha buyurtma va summa;
- kassa kirim/chiqim, topshirilgan buyurtmalardan sof foyda;
- zavodlar: nechta tayyorladi, o'rtacha necha kunda, muddatida necha foizi.

## Hozirgi holat (19.12.2026)

- **Supabase:** `mebel-crm` loyihasi (Frankfurt) ochilgan, 7 ta migratsiya qo'llangan, xavfsizlik tekshiruvi o'tgan.
- **Vercel:** `mebel-crm` loyihasi ochilgan (Next.js, Node 22, Frankfurt). Kiritilgan: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `CRON_SECRET`, `TELEGRAM_WEBHOOK_SECRET`.
- **Qolgan:** kodni yuklash va 3 ta maxfiy o'zgaruvchini o'zingiz kiritish: `SUPABASE_SERVICE_ROLE_KEY` (Supabase → Settings → API), `TELEGRAM_BOT_TOKEN` va `NEXT_PUBLIC_TELEGRAM_BOT_USERNAME` (@BotFather).
- Telegram webhook'ni curl bilan emas, saytdagi **Profil → "Webhook'ni ulash"** tugmasi bilan ulang.

## Serverga chiqarish (to'liq)

1. **Supabase:** yangi loyiha (region: Frankfurt). SQL Editor'da `supabase/migrations/` dagi 7 faylni tartib bilan ishga tushiring.
2. **Telegram bot:** @BotFather → `/newbot` → token va bot username'ni oling.
3. **Vercel:** reponi ulang, Environment Variables:
   | O'zgaruvchi | Qayerdan |
   | --- | --- |
   | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase → Settings → API |
   | `SUPABASE_SERVICE_ROLE_KEY` | Supabase → Settings → API (maxfiy!) |
   | `TELEGRAM_BOT_TOKEN`, `NEXT_PUBLIC_TELEGRAM_BOT_USERNAME` | @BotFather |
   | `TELEGRAM_WEBHOOK_SECRET`, `CRON_SECRET` | o'zingiz o'ylab topgan uzun tasodifiy satr |
4. **Webhook'ni ulash** (deploy'dan keyin bir marta):
   ```bash
   curl "https://api.telegram.org/bot<TOKEN>/setWebhook" \
     -d "url=https://<sizning-domen>/api/telegram/webhook" \
     -d "secret_token=<TELEGRAM_WEBHOOK_SECRET>" \
     -d 'allowed_updates=["message"]'
   ```
5. **Cron:** `vercel.json` ertalabki xulosani har kuni 04:00 UTC (09:00 Toshkent) da chaqiradi. Xabarlar odatda darhol ketadi; qo'shimcha kafolat uchun cron-job.org'da `/api/telegram/dispatch` ni har 5 daqiqada `Authorization: Bearer <CRON_SECRET>` bilan chaqirishni sozlang (Vercel bepul tarifida cron kuniga 1 marta).
6. Telefondan kiring → ro'yxatdan o'ting → kompaniya oching → jamoa, zavod, katalog qo'shing → birinchi lid.

## AI Agentlik (Ibrat AI Agency)

7 ta agent CRM ichida modul sifatida ishlaydi: **CEO AI, Content Marketing AI, Copywriter AI, SMM Manager AI, SEO Specialist AI, Targetolog AI, Marketing Analyst AI**. Make yoki n8n ishlatilmaydi, qo'shimcha xarajat yo'q.

- **Oqim:** Boss → CEO AI (rejalaydi va taqsimlaydi) → agent → CEO sifat nazorati → kerak bo'lsa Boss tasdig'i → DONE.
- **Bazada majburiy qoidalar** (`0040_ai_agency`): holat mashinasi (BACKLOG/READY/IN_PROGRESS/REVIEW/APPROVAL/DONE/FAILED/BLOCKED), takroriy topshiriq himoyasi, 3 marta qayta urinish (2ⁿ daqiqa kechikish), o'zgarmas audit jurnali, favqulodda to'xtatish. Tashqi amallar (nashr, reklama, to'lov, mijozga xabar, pullik API) faqat Boss tasdig'i bilan.
- **Bepul ishlaydiganlar:** CEO (rejalash, QC) va Analyst (CRM KPI, deterministik hisob). Matn yozuvchi agentlar LLM o'chiq bo'lsa BLOCKED holatiga o'tadi va tayyor prompt paketini qaytaradi.
- **Kirish:** web `/agentlik` (CEO markazi, Kanban, agent kabinetlari, hisobotlar, jurnal, integratsiyalar); Telegram (faqat admin): `/agents /task /tasks /content /copywriter /smm /seo /ads /analytics /kpi /report /budget /approve /reject /stop /resume`.
- **Hisobotlar (Toshkent vaqti):** 09:00 ertalabki, 18:00 kunlik, yakshanba 18:00 haftalik, oyning 1–3 kunlari oylik (`/api/cron/agency`).
- **Rollback:** `supabase/rollback/0040_down.sql` (faqat `ai_*` obyektlarini o'chiradi, CRM'ga tegmaydi).

Ixtiyoriy env (Boss qarori bilan):

| O'zgaruvchi | Nima uchun |
|---|---|
| `AI_LLM_ENABLED=true`, `ANTHROPIC_API_KEY`, `AI_LLM_MONTHLY_USD` | Matn yozuvchi agentlar uchun Claude. **Pullik.** Oylik chegara 0 bo'lsa hech bir so'rov ketmaydi |
| `AI_LLM_MODEL` | Standart: `claude-opus-5-5` |
| `GOOGLE_SERVICE_ACCOUNT_JSON`, `IBRAT_SHEET_ID` | IBRAT MARKETING OS jadvalini o'qish (faqat o'qish huquqi) |

Sinov: `npm run test:agency` va `EXTRA_TESTS=agency bash supabase/tests/run_local.sh`.

## Sinovlar

`supabase/tests/` dagi fayllar toza Postgres'da (auth stub bilan) tartib bilan ishga tushiriladi: `rls` → `leads` → `orders` → `production` → `money` → `telegram`. Har biri "OK: ..." xabarlari bilan himoya qoidalarini tekshiradi.
