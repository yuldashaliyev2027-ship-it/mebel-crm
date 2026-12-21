# Production tayyorligi — xulosa: **NO-GO (hozircha)**

Kod tomoni: barcha P0/P1/P2 tuzatilgan va testlangan (REGRESSION_TEST_RESULTS.md). Lekin productionga chiqishdan oldin:

Majburiy (Boss qarori kerak):
1. Prod bazaning zaxirasi (BACKUP_RESTORE.md) — migratsiyadan oldin.
2. Prod'dagi mavjud TEST yozuvlarni tekshirish: `scripts/db/prod_readonly_reconcile.sql` (faqat o'qish). Hozirgi ma'lumot (oldingi o'qish): leads_test 2/6, orders_test 1/3, TEST buyurtmalarda to'lov yo'q.
3. Migratsiya: 0042, keyin 0043 (moliya keyin qo'shilsa — `_fin_test_isolation_patch()`).
4. Faza-3 moliya tarmog'i bilan birlashtirish (`/pul` ziddiyati).
5. Jonli preview uchun alohida test Supabase (hozir yo'q — free limit).

Ixtiyoriy / keyin:
- Haqiqiy AI provider (Anthropic) + oylik budjet — Boss tasdig'i bilan (hozir o'chiq, matn agentlari prompt paketi beradi).
- Agentlikdan tashqari 6 sahifada admin kalit yo'qligida 500 (oldindan mavjud).
- ESLint sozlash.

GO mezoni: 1–4 bajarilgan + prod migratsiyadan keyin read-only smoke (sof kassa CRM=Dashboard=Agentlik).
