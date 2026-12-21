# Preview tekshiruvi

- Vercel preview'da `NEXT_PUBLIC_SUPABASE_*` production bazaga ishora qiladi (barcha muhitlar uchun bitta qiymat). Shuning uchun preview **ataylab bloklanadi**: middleware 503 `PREVIEW_DB_IS_PRODUCTION`, hech qanday o'qish/yozish yo'q. Tekshirildi: `mebel-5b1fsktm0-…vercel.app/agentlik` → 503, `x-deployment-guard: PREVIEW_DB_IS_PRODUCTION`.
- Vercel Deployment Protection o'zgartirilmadi.
- Bepul alternativa (bajarildi): lokal izolyatsiyalangan Supabase + sintetik seed → ilova ishga tushirildi → sahifalar statik HTML suratga olindi (`scripts/demo/snapshot.cjs`) → shaxsiy artifact sifatida ko'rish uchun.
- Jonli preview uchun kerak: alohida Supabase loyiha (free tier limiti to'lgan: 2 ta faol loyiha) → Boss qarori: (a) boshqa loyihani pauza, (b) pullik plan, (c) boshqa Supabase hisob/tashkilot. Keyin Vercel → Preview env: `NEXT_PUBLIC_SUPABASE_URL/ANON_KEY` + `SUPABASE_SERVICE_ROLE_KEY` (test bazaniki), `scripts/demo/setup-local.sh` analogini test bazaga.
