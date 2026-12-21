# TEST izolyatsiyasi

Qoidalar (bazada majburiy, frontga ishonilmaydi):
1. `payments.is_test` buyurtmadan meros; keyin o'zgartirib bo'lmaydi (faqat `app.test_cascade` ichida).
2. Buyurtma mijozdan meros; mijoz TEST bo'lsa buyurtma TEST. TEST holati o'zgarsa to'lovlarga kaskad.
3. Lid ↔ mijoz bog'lanishi faqat bir xil kontekstda. TEST lid real mijoz raqamiga ega bo'lsa konvertatsiya bloklanadi (real mijoz o'zgarmaydi).
4. AI topshiriqlar: bola topshiriq ota kontekstini (TEST, muhit) oladi; audit/xato/tashqi amal yozuvlari topshiriqdan meros.
5. Idempotentlik doirasi: (kompaniya, muhit, TEST, kalit). TEST ID lar `TEST-` prefiksli.
6. Hisobotlar: real hisobot `is_test=false`, TEST alohida (UI'da 🧪 tugma).
7. Mock AI faqat TEST topshiriqlarda; natija `synthetic: true`, usd 0, UI'da "🧪 SINTETIK (mock)" belgisi. Real topshiriqda provider yo'q → prompt paketi bilan BLOCKED (soxta natija yo'q).

Production'dagi mavjud TEST yozuvlar: `scripts/db/prod_readonly_reconcile.sql` — FAQAT o'qish so'rovlari (TEST lid real mijozga bog'langanmi va h.k.). Ishga tushirish Boss ruxsati bilan.
