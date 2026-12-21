// Interaktiv demo (docs/demo/ibrat-os-demo.html) uchun brauzer E2E sinovi.
// Ishga tushirish: node scripts/demo/interactive-e2e.cjs [screenshots-dir]
const { chromium } = require("playwright");
const path = require("path");
const FILE = "file://" + path.resolve(__dirname, "../../docs/demo/ibrat-os-demo.html");
const SHOTS = process.argv[2];
const res = [];
const check = (name, ok, info = "") => { res.push({ name, ok: !!ok, info }); console.log((ok ? "PASS " : "FAIL ") + name + (info ? " — " + info : "")); };
const money = (s) => Number(String(s).replace(/[^\d−-]/g, "").replace("−", "-"));

(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
  const pg = await ctx.newPage();
  const errors = [];
  pg.on("pageerror", (e) => errors.push(e.message));
  pg.on("console", (m) => m.type() === "error" && !/fonts\.g/.test(m.text()) && errors.push(m.text()));
  await pg.route(/fonts\.(googleapis|gstatic)/, (r) => r.fulfill({ status: 200, contentType: "text/css", body: "" })); // tarmoqsiz muhit
  await pg.goto(FILE + "#dashboard");
  const fin = (per, test) => pg.evaluate(([p, t]) => window.__demo.fin(window.__demo.S, window.__demo.periodRange(p), t), [per, test]);
  const go = async (h) => { await pg.evaluate((x) => (location.hash = x), h); await pg.waitForTimeout(150); };

  check("DEMO banner ko'rinadi", await pg.isVisible("[data-demo-banner]"));
  check("Boshlang'ich sof pul oqimi 700 000", (await fin("month", false)).net === 700000, String((await fin("month", false)).net));
  check("Dashboard sarlavhasi 700 000", /700\s000/.test(await pg.textContent("h1")), await pg.textContent("h1"));
  await go("tests");
  const t = await pg.$$eval("#tests tbody tr", (r) => r.map((x) => [x.dataset.ok, x.cells[0].textContent]));
  check("Brauzer moliyaviy testlari hammasi PASS", t.length >= 20 && t.every((x) => x[0] === "true"), t.filter((x) => x[0] !== "true").map((x) => x[1]).join("; ") || t.length + " ta");

  // 1-4: TEST mijoz, buyurtma, avans, xarajat
  await go("customers");
  await pg.fill("#cust-name", "Sinov mijoz"); await pg.fill("#cust-phone", "+998 99 111 2233"); await pg.check("#cust-test");
  await pg.click("form[data-form=customer] button[type=submit]");
  await go("orders");
  const testCust = await pg.evaluate(() => window.__demo.S.customers.find((c) => c.name === "Sinov mijoz").id);
  await pg.selectOption("#ord-cust", testCust);
  await pg.locator("input[name^=q_]").nth(1).fill("1");
  await pg.click("form[data-form=order] button[type=submit]");
  await pg.waitForTimeout(200);
  check("TEST buyurtma yaratildi va TEST belgisida", await pg.evaluate(() => { const o = window.__demo.S.orders.at(-1); return o.is_test; }));
  await pg.fill("#pay-amount", "300000"); await pg.click("form[data-form=pay] button[type=submit]");
  await go("kassa");
  await pg.fill("#exp-amount", "75000"); await pg.check("#exp-test"); await pg.click("form[data-form=expense] button[type=submit]");
  check("TEST amallardan keyin REAL sof o'zgarmadi (700 000)", (await fin("month", false)).net === 700000);
  check("TEST ko'rinishi: 50 400 000 + 300 000 − 75 000", (await fin("month", true)).net === 50400000 + 300000 - 75000, String((await fin("month", true)).net));

  // Real oqim: lid -> mijoz -> buyurtma -> avans -> to'lov -> yetkazish -> qoldiq qarz
  await go("leads");
  await pg.fill("#lead-name", "Yangi mijoz"); await pg.fill("#lead-phone", "+998 90 555 6677");
  await pg.click("form[data-form=lead] button[type=submit]");
  await pg.click("form[data-form=lead] button[type=submit]").catch(() => {});
  const n = await pg.evaluate(() => window.__demo.S.leads.filter((l) => l.name === "Yangi mijoz").length);
  check("Takroriy yuborish bitta lid yaratdi", n === 1, n + " ta");
  const lid = await pg.evaluate(() => window.__demo.S.leads.find((l) => l.name === "Yangi mijoz").id);
  await pg.click(`button[data-act=lead-win][data-id=${lid}]`);
  await pg.waitForTimeout(200);
  check("Lid real mijozga aylandi, buyurtma formasi tanlangan", (await pg.inputValue("#ord-cust")) !== "");
  await pg.locator("input[name^=q_]").nth(0).fill("1");
  await pg.click("form[data-form=order] button[type=submit]"); await pg.waitForTimeout(200);
  await pg.fill("#pay-amount", "500000"); await pg.click("form[data-form=pay] button[type=submit]");
  await pg.fill("#pay-amount", "99000000"); await pg.click("form[data-form=pay] button[type=submit]");
  check("Qarzdan ortiq to'lov rad etildi", await pg.isVisible("#toast .err"));
  await pg.fill("#pay-amount", "400000"); await pg.selectOption("#pay-type", "payment"); await pg.click("form[data-form=pay] button[type=submit]");
  for (let i = 0; i < 3; i++) { await pg.click("button[data-act=ord-next]"); await pg.waitForTimeout(80); }
  const debt = await pg.evaluate(() => { const S = window.__demo.S, o = S.orders.at(-1); return o.status + ":" + (o.items[0].price - 900000); });
  check("Buyurtma yetkazildi, qoldiq qarz to'g'ri", /delivered:8000000/.test(debt), debt);
  await go("kassa");
  await pg.fill("#exp-amount", "100000"); await pg.selectOption("#exp-cat", "marketing"); await pg.click("form[data-form=expense] button[type=submit]");
  const f = await fin("month", false);
  check("Sof pul oqimi: 700 000 + 900 000 − 100 000 = 1 500 000", f.net === 1500000, String(f.net));
  check("Yalpi foyda = 8 900 000 − 6 200 000", f.gross === 2700000, String(f.gross));
  check("Sof foyda = yalpi − xarajat (200 000)", f.profit === 2500000, String(f.profit));
  await go("dashboard");
  check("Dashboard KPI 1 500 000 ko'rsatadi", /1\s500\s000/.test(await pg.textContent(".kpi.main")));
  await go("finance");
  check("Moliya hisobotida ham 1 500 000", /1\s500\s000/.test(await pg.textContent("main")));
  await go("kassa");
  check("Kassa sarlavhasida ham 1 500 000", /1\s500\s000/.test(await pg.textContent("h1")));
  await go("debts");
  check("Qarzdorlik sahifasi qarzlarni ko'rsatadi", money(await pg.textContent("h1")) > 0);

  // AI agentlik: 30 kunlik kampaniya, SEO timeout simulyatsiyasi
  await go("agency");
  await pg.check("#camp-fail");
  await pg.click("form[data-form=campaign] button[type=submit]");
  const waitFor = async (fn, ms = 30000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await pg.evaluate(fn)) return true; await pg.waitForTimeout(200); } return false; };
  check("CEO 6 ta agentga taqsimladi", await waitFor(() => window.__demo.S.tasks.filter((t) => t.parent).length === 6));
  check("Copy natijasi Boss tasdig'iga keldi", await waitFor(() => window.__demo.S.tasks.some((t) => t.agent === "COPY" && t.status === "AWAITING_APPROVAL")));
  const copyId = await pg.evaluate(() => window.__demo.S.tasks.find((t) => t.agent === "COPY").id);
  check("SMM va Target Copy tasdig'igacha kutmoqda", await pg.evaluate(() => window.__demo.S.tasks.filter((t) => ["SMM", "TARGET"].includes(t.agent)).every((t) => t.status === "BACKLOG")));
  await go("approvals");
  await pg.click(`button[data-act=task-no][data-id=${copyId}]`);
  check("Sababsiz rad etish qabul qilinmadi", await pg.evaluate((id) => window.__demo.S.tasks.find((t) => t.id === id).status === "AWAITING_APPROVAL", copyId));
  await pg.fill(`#rej-${copyId}`, "Hook kuchsizroq");
  await pg.click(`button[data-act=task-no][data-id=${copyId}]`);
  check("Rad etish ishladi", await pg.evaluate((id) => window.__demo.S.tasks.find((t) => t.id === id).status === "REJECTED", copyId));
  await go("task-" + copyId);
  await pg.click(`button[data-act=task-restart][data-id=${copyId}]`);
  check("Qayta ishga tushirilgan Copy yana tasdiqqa keldi", await waitFor(() => window.__demo.S.tasks.some((t) => t.agent === "COPY" && t.status === "AWAITING_APPROVAL")));
  await go("approvals");
  await pg.click(`button[data-act=task-ok][data-id=${copyId}]`);
  check("Target tasdiqqa keldi", await waitFor(() => window.__demo.S.tasks.some((t) => t.agent === "TARGET" && t.status === "AWAITING_APPROVAL")));
  await go("approvals");
  const tgId = await pg.evaluate(() => window.__demo.S.tasks.find((t) => t.agent === "TARGET").id);
  await pg.click(`button[data-act=task-ok][data-id=${tgId}]`);
  check("CEO sifat nazoratidan so'ng kampaniya Boss tasdig'ida", await waitFor(() => window.__demo.S.tasks.some((t) => !t.parent && t.status === "AWAITING_APPROVAL")));
  const seo = await pg.evaluate(() => window.__demo.S.tasks.find((t) => t.agent === "SEO"));
  check("SEO 2 marta timeoutdan keyin 3-urinishda bajarildi", seo.status === "DONE" && seo.attempts === 3, seo.status + " " + seo.attempts);
  check("SMM 30 kunlik kalendarni kontent zavodga qo'shdi", await pg.evaluate(() => window.__demo.S.contents.filter((k) => k.task_id).length === 30));
  const an = await pg.evaluate(() => window.__demo.S.tasks.find((t) => t.agent === "ANALYST").output);
  check("Analyst haqiqiy demo ma'lumotdan hisobladi (sof 1 500 000)", /1\s500\s000/.test(an.kpi["Sof pul oqimi"]), an.kpi["Sof pul oqimi"]);
  await go("approvals");
  const pid = await pg.evaluate(() => window.__demo.S.tasks.find((t) => !t.parent).id);
  await pg.click(`button[data-act=task-ok][data-id=${pid}]`);
  check("Yakuniy kampaniya tasdiqlandi", await pg.evaluate((id) => window.__demo.S.tasks.find((t) => t.id === id).status === "APPROVED", pid));
  if (SHOTS) { await go("task-" + pid); await pg.screenshot({ path: SHOTS + "/campaign.png", fullPage: true }); }

  // Kontent zavod
  await go("content");
  await pg.selectOption("#plan-days", "7"); await pg.click("form[data-form=plan] button[type=submit]");
  const kid = await pg.evaluate(() => window.__demo.S.contents.find((k) => !k.task_id).id);
  for (let i = 0; i < 4; i++) await pg.click(`button[data-act=ct-next][data-id=${kid}]`);
  await pg.fill(`#ct-${kid}`, "Divan atigi 5 000 000 so'm, 30% chegirma, faqat bugun!");
  await pg.click(`button[data-act=ct-next][data-id=${kid}]`); // DESIGN -> REVIEW
  await pg.click(`button[data-act=ct-next][data-id=${kid}]`); // REVIEW tekshiruvi
  const k1 = await pg.evaluate((id) => window.__demo.S.contents.find((k) => k.id === id), kid);
  check("Soxta narx/chegirma/manipulyatsiya bloklandi", k1.status === "REVIEW" && k1.issues.length >= 3, k1.issues.join("; "));
  await pg.fill(`#ct-${kid}`, "Divan \"Nafis\": qulay va mustahkam. Ranglarni ko'rish uchun Telegramga yozing.");
  await pg.click(`button[data-act=ct-next][data-id=${kid}]`);
  check("Toza matn Boss tasdig'iga o'tdi", await pg.evaluate((id) => window.__demo.S.contents.find((k) => k.id === id).status === "APPROVAL", kid));
  await go("approvals");
  await pg.click(`button[data-act=ct-ok][data-id=${kid}]`);
  check("Kontent READY, PUBLISHED qo'yilmadi", await pg.evaluate((id) => window.__demo.S.contents.find((k) => k.id === id).status === "READY", kid));

  // Telegram simulyatori
  await go("telegram");
  await pg.fill("#tg-cmd", "/finance"); await pg.click("form[data-form=tg] button[type=submit]");
  check("Telegram /finance javobi sof 1 500 000", /1\s500\s000/.test(await pg.textContent("#chat")));
  await pg.selectOption("#tg-user", "5555"); await pg.fill("#tg-cmd", "/dashboard"); await pg.click("form[data-form=tg] button[type=submit]");
  check("Ruxsatsiz Telegram foydalanuvchi rad etildi", /Ruxsat yo'q/.test(await pg.textContent("#chat")));

  await go("audit");
  const aud = await pg.evaluate(() => window.__demo.S.audit.length);
  check("Audit jurnalida yozuvlar bor", aud > 20, aud + " ta");

  // Saqlanish va LOCAL rejim
  await pg.reload(); await pg.waitForTimeout(300);
  check("Sahifa yangilanganda ma'lumot saqlandi", (await fin("month", false)).net === 1500000);
  await go("settings"); await pg.click("button[data-mode=local]");
  await go("agency"); await pg.fill("#camp-text", "Ibrat Mebel uchun 7 kunlik oshxona stoli kampaniyasi"); await pg.click("form[data-form=campaign] button[type=submit]");
  check("LOCAL rejim: matn agentlari prompt paketi bilan BLOCKED", await waitFor(() => window.__demo.S.tasks.some((t) => t.agent === "CONTENT" && t.status === "BLOCKED" && t.output && t.output.system)));
  check("LOCAL rejim: Analyst baribir ishladi", await waitFor(() => window.__demo.S.tasks.filter((t) => t.agent === "ANALYST" && t.status === "DONE").length === 2));

  // Mobil va desktop: gorizontal siljish yo'q
  const pages = ["dashboard", "leads", "customers", "orders", "products", "kassa", "debts", "finance", "agency", "agent-ceo", "content", "approvals", "audit", "integrations", "telegram", "reports", "tests", "settings", "order-" + (await pg.evaluate(() => window.__demo.S.orders[0].id)), "task-" + pid];
  for (const [w, h] of [[360, 740], [390, 844], [412, 915], [768, 1024], [1280, 800]]) {
    await pg.setViewportSize({ width: w, height: h });
    const bad = [];
    for (const p of pages) { await go(p); const o = await pg.evaluate(() => document.documentElement.scrollWidth - innerWidth); if (o > 1) bad.push(p + "+" + o); }
    check(`${w}px: ${pages.length} sahifada gorizontal siljish yo'q`, !bad.length, bad.join(", "));
  }
  if (SHOTS) {
    await pg.setViewportSize({ width: 390, height: 844 });
    for (const p of ["dashboard", "agency", "content", "kassa"]) { await go(p); await pg.screenshot({ path: `${SHOTS}/m-${p}.png` }); }
    await pg.setViewportSize({ width: 1280, height: 800 }); await go("dashboard"); await pg.screenshot({ path: SHOTS + "/d-dashboard.png" });
  }
  await go("settings"); await pg.click("button[data-act=reset]"); await pg.click("#dlgok");
  await pg.waitForTimeout(200);
  check("Demo ma'lumotlari qayta tiklandi (700 000)", (await fin("month", false)).net === 700000);
  check("Brauzer konsolida xato yo'q", !errors.length, errors.join(" | "));
  await b.close();
  const pass = res.filter((r) => r.ok).length;
  console.log(`\nJAMI: ${pass}/${res.length} PASS`);
  process.exit(pass === res.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(2); });
