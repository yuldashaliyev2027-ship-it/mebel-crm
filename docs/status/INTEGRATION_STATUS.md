# Integratsiyalar holati (real ilova)

Sahifa: `/agentlik/integratsiyalar` — faqat env nomlarini o'qiydi, qiymatlarni ko'rsatmaydi.

| Xizmat | Holat | Izoh |
|---|---|---|
| Supabase | CONNECTED (prod) | Preview prod bazaga ulangani uchun 503 (himoya) |
| Vercel | CONNECTED | Preview build READY |
| Telegram Bot | Kod tayyor (/profit /finance /sales /leads /debts /orders /marketing /approve /reject) | Real yuborish tekshirilmadi; preview'da tashqi amallar bloklangan |
| Google Sheets / Drive | Kod bor, kalit tekshirilmadi | |
| AI (Anthropic / OpenAI / Gemini / OpenRouter) | NOT CONFIGURED | Bitta adapter tayyor, fetch-mock bilan sinalgan; `AI_LLM_ENABLED=false`, taklif $5/oy |
| Meta Ads / Google Ads | DISABLED | pullik, tasdiqsiz yoqilmaydi |
| Kontent nashri (Instagram/Telegram/...) | DISABLED | Kontent faqat READY bosqichigacha; tashqi nashr yo'q |
| GA4, Search Console, Canva | NOT CONFIGURED | |
