# QA findings (Codex audit V4.0) — holat

Manba: "IBRAT BUSINESS OS — CRITICAL FIX EXECUTION V4.0". Har bir topilma: holat, dalil (test/commit).

| ID | Muammo | Holat | Dalil |
|---|---|---|---|
| P0-01 | TEST to'lovlar moliyada hisoblangan (700 000 o'rniga 50 700 000) | ✅ TUZATILDI | `0042` + `test_isolation_test.sql` (CRM/Dashboard/Agentlik/Moliya = 700 000); UI E2E `/pul`, `/`, `/agentlik` |
| P0-02 | TEST bayrog'i lid→mijoz→buyurtma→to'lovda yo'qoladi (400k avans real kassaga) | ✅ TUZATILDI | `0042` triggerlari (meros, o'zgarmaslik), `win_lead` kontekst tekshiruvi; seed'da 400 000 TEST avans real hisobotga kirmaydi |
| P0-03 | `/pul` `.limit(500)` va `.lte(23:59:59)` | ✅ TUZATILDI | `cash_totals` (DB agregat), sahifalash 100/sahifa, yarim ochiq Asia/Tashkent oraliq; 502 to'lov = 510 000 (SQL + UI) |
| P0-04 | Preview prod bazaga ulanadi, GET'da `ai_ensure_agents` yozadi | ✅ TUZATILDI | `lib/deploy-guard.ts` + middleware 503 (Vercel preview'da tasdiqlandi); sahifa GET'da yozuv 0 (UI E2E sanog'i) |
| P1-01 | CEO QC ichki 800k ni reklama narxi deb rad etgan | ✅ TUZATILDI | `lib/agency/qc.ts` kontent turlari; integratsiya: ichki 800 000 → DONE, tasdiqlanmagan narx → BLOCKED, 1 urinish |
| P1-02 | TEST va REAL idempotentlik kalitlari to'qnashadi | ✅ TUZATILDI | `0043` noyob indeks (company, environment, is_test, key), `TEST-` ID; integratsiya: takroriy so'rov = duplicate |
| P1-03 | Hosila yozuvlar is_test meros olmaydi | ✅ TUZATILDI | `0043` meros triggerlari (bola topshiriq, audit, xato, tashqi amal) |
| P1-04 | TEST xarajat KPI'ga oqadi | ✅ TUZATILDI | `ai_usage_summary` paid_real/paid_test/synthetic; real pullik xarajat TEST ortida yashirilmaydi (paid_total) |
| P1-05 | Admin kalitsiz agentlik sahifasi 500 | ✅ TUZATILDI (agentlik doirasi) | `tryCreateAdminClient` → ADMIN_CONFIGURATION_REQUIRED; sahifa faqat sessiya bilan o'qiydi. ⚠️ Agentlikdan tashqari 6 sahifa (integratsiyalar, sozlamalar, zavod, jamoa, meta, leads/in) hali `createAdminClient` ishlatadi — oldindan mavjud, alohida vazifa |
| P1-06 | LLM timeout 90s > cron 60s | ✅ TUZATILDI | AbortController, ishchi muddati 35–50s, lease 120s (min 15s), tiklash + eksponensial backoff, dead-letter, bekor qilish; integratsiya testlari |
| P2-01 | Agent kartalari haqiqiy holatni ko'rsatmaydi | ✅ TUZATILDI | `lib/agency/status.ts` (9 holat) + `ai_agent_runtime`; kartalarda provider, oxirgi ish/muvaffaqiyat/xato, sanoqlar, rejim, xarajat |
| P2-02 | Prompt paketi noto'g'ri tur bilan tekshiriladi | ✅ TUZATILDI | `lib/agency/payload.ts` `classifyPayload` (prompt_package/report/blocked/error/unknown), UI sintetik belgisi |
| P2-03 | SQL runner xatolarni yashiradi | ✅ TUZATILDI | `run_local.sh`: ON_ERROR_STOP, exit kod, salbiy nazorat (runner o'zi sinovdan o'tadi) |

Qo'shimcha topilgan va tuzatilgan:
- Vercel preview build PR #1 da yiqilgan (prerender paytida guard) → `988213a`.
- Agentlik "Kassaga kirim 800 000" (qaytarishsiz, chiqimdan oldin) va boshqa sahifalardagi "sof 700 000" o'rtasida tushuntirilmagan farq → kartada sof 700 000 + formula (`746ec40`).
- `/pul` mobil (360–412px) kartalar o'ngdan kesilgan → `243794b`; E2E endi kesilgan kontentni ham tekshiradi.
