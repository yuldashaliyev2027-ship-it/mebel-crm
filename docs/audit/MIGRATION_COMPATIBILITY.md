# Migratsiya mosligi

Prod tarixi (oldin faqat o'qib tekshirilgan): 0001–0022, 0040, 0041 qo'llangan. Faza-3 moliya (0023–0026) hali prodda YO'Q.
Raqamlar o'zgartirilmadi, 0040/0041 qayta qo'llanmaydi; yangi: 0042, 0043.

| Tartib | Ketma-ketlik | Natija |
|---|---|---|
| B (fayl nomi) | 0001…0026, 0040–0043 | ✅ 16 fayl, 228 OK |
| A1 (prod tarixi) | 0001–0022, 0040, 0041, 0023–0026, 0042, 0043 | ✅ 16 fayl, 228 OK |
| A2 (bu PR avval, moliya keyin) | 0001–0022, 0040–0043, 0023–0026 + `select _fin_test_isolation_patch();` | ✅ 16 fayl, 228 OK. Patch'siz → FAIL (50 700 000) — test xatoni ushlaydi |
| Faqat shu tarmoq (moliyasiz) | 0001–0022, 0040–0043 | ✅ 13 fayl, 193 OK |
| Supabase CLI (Postgres 17) | barcha 28 migratsiya toza bazaga | ✅ |

MAJBURIY: agar 0023 (moliya) 0042 dan KEYIN qo'llansa — darhol `select _fin_test_isolation_patch();`.
Birlashtirish ziddiyati: `app/(app)/pul/page.tsx` — moliya tarmog'ida eski `limit(500)`/`lte` versiya; shu tarmoqdagi versiya olinishi kerak (moliya bo'limlari qo'lda qo'shiladi). `supabase/tests/run_local.sh` — shu tarmoqdagi versiya.
