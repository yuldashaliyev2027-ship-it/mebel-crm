## Bilimlar xaritasi (graphify) — AI agentlar uchun qoida

Bu repo uchun graphify bilimlar xaritasi bor: `graphify-out/PROJECT_CONTEXT.md` (qisqa, ~1-1.5k token) va `graphify-out/graph.json`.

1. Ishni boshlashdan oldin `graphify-out/PROJECT_CONTEXT.md` ni o'qing. Butun repo'ni o'qimang, grep bilan qidirishdan oldin xaritadan foydalaning.
2. Aniq savollar uchun (AI'siz, bepul):
   - `graphify def NOM` — funksiya qayerda yozilgan
   - `graphify callers NOM` / `graphify callees NOM` — kim chaqiradi / nimani chaqiradi
   - `graphify affected NOM` — o'zgartirsam nima buziladi
   - `graphify query "savol" --budget 1500` — umumiy savol, javob 1500 token bilan cheklangan
3. Kod o'zgargandan keyin xaritani yangilang: `graphify update . --no-cluster` (AI'siz, soniyalar).
4. Foydali javobni keyingi sessiyalar uchun saqlang:
   `graphify save-result --question "..." --answer "..." --nodes "NOM" --outcome useful`
   Xato javob bo'lsa: `--outcome corrected --correction "to'g'risi ..."`.
5. Xaritada `.env`, kalitlar va mijoz ma'lumotlari yo'q. Ularni xaritaga qo'shmang.
6. `graphify extract` ni semantik (AI) rejimda kalit bilan ishga tushirmang: bu pullik bo'lishi mumkin. Faqat `--code-only`.
