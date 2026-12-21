# Loyiha holati — Ibrat Business OS

Yangilangan: 2026-12-21 · Verdikt: **NO-GO** (kod tayyor; prod qadamlari Boss tasdig'ini kutmoqda)

## Tarmoqlar
| Tarmoq | Vazifa | Holat |
|---|---|---|
| `claude/laughing-allen-xeet3o` (PR #1, draft) | AI Agency + QA tuzatishlari | Barcha tuzatishlar shu yerda |
| `claude/ibrat-os-integration` | Agency + Finance (`ibrat-os/faza-3-moliya`) birlashmasi | Build, SQL, integratsiya, UI testlari PASS |
| `main` | Production | O'zgartirilmagan |

## Production baza (faqat o'qish, 2026-12-21)
- Migratsiyalar: 0001–0022 (0019 nomi farqli: `0018_customer_360`), 0040, 0041. 0023–0026, 0042–0044 qo'llanmagan.
- Sanoq: leads 6 (TEST 2), customers 2 (TEST 0), orders 3 (TEST 1), payments 0, ai_tasks 0. Hajm 15 MB. RLS hamma jadvalda yoqilgan.
- Topilma: 1 ta TEST buyurtma (`cf8917e3…`, holati `in_production`) real mijozga bog'langan. To'lovi yo'q, demak moliyaga ta'siri 0. 0042 bu holatga mos: trigger faqat yangi yozuvlarda ishlaydi, mavjud qatorni buzmaydi. O'chirilmadi.
- To'liq ma'lumot zaxirasi: BLOCKED. Shifrlangan va doimiy saqlash joyi yo'q; bepul tarifda yuklab olinadigan backup yo'q. Konteyner vaqtinchalik.

## Interaktiv demo
- Havola: https://claude.ai/artifact/W21SFAfxUjJEbxQTY6PUYS (faqat egasi ko'radi)
- Fayl: `docs/demo/ibrat-os-demo.html` (brauzerda ochiladi, internetsiz ham ishlaydi; shriftlar fallback)
- Sinov: `node scripts/demo/interactive-e2e.cjs` → 46/46

Batafsil: TASK_TRACKER.md, TEST_RESULTS.md, NEXT_ACTIONS.md.
