// Kontent fabrikasi E2E (faqat lokal Supabase + lokal ilova): reja → 12 bosqich → QC → Boss rad/tasdiq → analitika.
// Ishlatish: DB_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres node scripts/demo/content-e2e.cjs [screenshots_dir]
const { chromium } = require("playwright");
const { execFileSync } = require("node:child_process");
const BASE = process.env.BASE || "http://127.0.0.1:3100";
const DB = process.env.DB_URL;
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(BASE) || !/@(127\.0\.0\.1|localhost):/.test(DB || "")) { console.error("Faqat lokal"); process.exit(2); }
const OUT = process.argv[2];
const sql = (q) => execFileSync("psql", [DB, "-XAtc", q], { encoding: "utf8" }).trim();
let ok = 0, fail = 0;
const check = (cond, msg) => { if (cond) { ok++; console.log("OK  " + msg); } else { fail++; console.log("FAIL " + msg); } };

async function login(page, email) {
  await page.goto(BASE + "/kirish");
  await page.fill("#email", email);
  await page.fill("#password", "Demo12345!");
  await Promise.all([page.waitForURL((u) => !u.pathname.startsWith("/kirish"), { timeout: 30000 }), page.click("button.btn")]);
}
const flash = async (page) => decodeURIComponent(new URL(page.url()).searchParams.get("xabar") || "");
// Oldingi xabarni URL'dan olib tashlab sahifani qayta ochamiz — aks holda eski xabar o'qiladi
async function clean(page) {
  const u = new URL(page.url()); u.searchParams.delete("xabar");
  if (page.url() !== u.href) await page.goto(u.href);
}
async function click(page, name, fresh = true) {
  if (fresh) await clean(page);
  await Promise.all([page.waitForURL(/xabar=/, { timeout: 30000 }), page.getByRole("button", { name }).first().click()]);
  return flash(page);
}

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await login(page, "owner@demo.local");

  const tag = "E2E-" + Date.now();
  const product = sql(`select p.id || '|' || p.name || '|' || p.base_price from products p join members m on m.company_id = p.company_id join auth.users u on u.id = m.user_id
    where u.email = 'owner@demo.local' and p.is_active and p.base_price > 0 order by p.name limit 1`).split("|");
  await page.goto(BASE + "/agentlik/kontent?test=1");
  check((await page.locator("h1").textContent()).includes("Kontent fabrikasi"), "sahifa ochildi");
  const before = Number(sql("select count(*) from content_items where is_test"));
  await page.selectOption('select[name="product_id"]', product[0]);
  await page.selectOption('select[name="days"]', "7");
  await page.fill('input[name="start"]', "2026-12-22");
  await page.check('input[name="is_test"]');
  const rid = await page.locator('input[name="request_id"]').inputValue();
  let m = await click(page, "Reja yaratish", false);
  check(/7 ta kontent/.test(m), "7 kunlik reja yaratildi: " + m);
  check(Number(sql("select count(*) from content_items where is_test")) === before + 7, "bazada +7 TEST kontent");
  // Takroriy yuborish (bir xil request_id)
  await page.goto(BASE + "/agentlik/kontent?test=1");
  await page.evaluate((r) => { document.querySelector('input[name="request_id"]').value = r; }, rid);
  await page.check('input[name="is_test"]');
  m = await click(page, "Reja yaratish", false);
  check(/takrorlanmadi/.test(m), "ikki marta bosish takroriy reja yaratmaydi");
  check(Number(sql("select count(*) from content_items where is_test")) === before + 7, "bazada hali +7");
  check(await page.locator('[data-testid="content-calendar"]').waitFor({ timeout: 10000 }).then(() => true, () => false), "kalendar ko'rinadi");
  if (OUT) await page.screenshot({ path: OUT + "/kontent-list-390.png", fullPage: true });

  const id = sql(`select id from content_items where is_test and data->>'plan_nonce' = '${rid.replace(/'/g, "")}' and platform = 'instagram' order by planned_date limit 1`);
  await page.goto(`${BASE}/agentlik/kontent/${id}`);
  // Bo'sh bosqichdan o'tib bo'lmaydi
  m = await click(page, /Keyingi:/);
  check(/to'ldirilmagan/.test(m), "bo'sh bosqich o'tkazilmaydi");
  for (const stage of ["PRODUCT", "AUDIENCE", "IDEA", "STRATEGY", "COPY", "SCRIPT", "DESIGN"]) {
    m = await click(page, /Shablon qo'yish/);
    check(/Shablon/.test(m), `${stage}: shablon (AI emas) qo'yildi`);
    if (stage === "COPY") {
      // Tasdiqlanmagan narx va da'vo qo'shamiz → QC bloklashi kerak
      await clean(page);
      const ta = page.locator('textarea[name="value"]');
      await ta.fill((await ta.inputValue()) + "\nFaqat 1 999 000 so'm! Eng arzon narx!");
      await click(page, "Saqlash", false);
    }
    m = await click(page, /Keyingi:/);
    check(/Bosqich:/.test(m), `${stage} → keyingi: ${m}`);
  }
  await clean(page);
  await page.fill('input[name="value"]', "19:00");
  await click(page, "Saqlash", false);
  m = await click(page, /Keyingi:/);
  check(/CEO sifat nazorati/.test(m), "Kalendar → QC");
  m = await click(page, /QC ni o'tkazish/);
  m = m.replace(/[\u00a0\u202f]/g, " ");
  check(/QC bloklandi/.test(m) && /1 999 000/.test(m) && /ustunlik/.test(m), "QC: tasdiqlanmagan narx va da'vo bloklandi");
  check(sql(`select stage from content_items where id = '${id}'`) === "QC", "bazada QC da qoldi");
  // Toza matn bilan qayta: QC bosqichida matnni tuzatish — DB orqali emas, UI yo'q → Boss rad etishi kerak emas; to'g'ridan-to'g'ri tuzatamiz
  sql(`update content_items set data = jsonb_set(data, '{copy}', to_jsonb(replace(replace(data->>'copy', E'\\nFaqat 1 999 000 so''m! Eng arzon narx!', ''), 'x', 'x'))) where id = '${id}'`);
  await page.reload();
  m = await click(page, /QC ni o'tkazish/);
  check(/Boss tasdig'i/.test(m), "QC o'tdi → Boss tasdig'i: " + m);
  // Rad etish
  await clean(page);
  await page.fill('input[name="note"]', "CTA aniqroq bo'lsin");
  m = await click(page, "Rad etish", false);
  check(/Kopirayting/.test(m), "Boss rad etdi → Kopirayting");
  check(await page.getByText("Boss rad etgan: CTA aniqroq bo'lsin").isVisible(), "rad sababi ko'rinadi");
  for (let i = 0; i < 4; i++) await click(page, /Keyingi:/); // COPY → SCRIPT → DESIGN → CALENDAR → QC
  m = await click(page, /QC ni o'tkazish/);
  check(/Boss tasdig'i/.test(m), "qayta QC o'tdi");
  m = await click(page, /Tasdiqlash/);
  check(/nashrga tayyor/.test(m), "Boss tasdiqladi → nashrga tayyor");
  check(await page.getByRole("button", { name: /Nashr qilish/ }).isDisabled(), "avtomatik nashr tugmasi o'chirilgan");
  check(sql(`select count(*) from ai_external_actions where company_id = (select company_id from content_items where id = '${id}') and kind = 'publish' and status = 'EXECUTED'`) === "0", "hech narsa nashr qilinmadi");
  m = await click(page, /Analitika/);
  check(/Analitika/.test(m), "READY → Analitika");
  await clean(page);
  await page.fill('input[name="reach"]', "120");
  await page.fill('input[name="source"]', "x");
  const html5 = await page.evaluate(() => document.querySelector('input[name="source"]').checkValidity());
  check(!html5, "manba 3 belgidan kam — forma qabul qilmaydi");
  await page.fill('input[name="source"]', "Instagram Insights (qo'lda)");
  m = await click(page, "Saqlash", false);
  check(/Analitika saqlandi/.test(m), "analitika manba bilan saqlandi");
  check(sql(`select metrics->>'reach' from content_items where id = '${id}'`) === "120", "bazada reach=120");
  check(Number(sql(`select count(*) from ai_audit_log where details->>'content_id' = '${id}'`)) >= 15, "audit jurnalida bosqichlar bor");
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  check(!overflow, "390px: gorizontal siljish yo'q");
  if (OUT) await page.screenshot({ path: OUT + "/kontent-item-390.png", fullPage: true });
  // Real ro'yxatda TEST yo'q
  await page.goto(BASE + "/agentlik/kontent");
  check(!(await page.content()).includes(tag) && (await page.locator(`a[href="/agentlik/kontent/${id}"]`).count()) === 0, "Real ro'yxatda TEST kontent ko'rinmaydi");
  check(errors.length === 0, "brauzerda JS xato yo'q " + errors.join("; "));
  await browser.close();
  console.log(`JAMI: ${ok} OK, ${fail} FAIL`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
