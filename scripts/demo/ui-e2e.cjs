// DEMO UI E2E — lokal ilova (http://127.0.0.1:3100) + lokal Supabase seed. Hech qanday tashqi chaqiruv yo'q.
// Ishlatish: OUT=/tmp/x DB_URL=postgresql://...@127.0.0.1:54322/postgres node scripts/demo/ui-e2e.cjs
const { chromium } = require("playwright");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const BASE = process.env.BASE || "http://127.0.0.1:3100";
const OUT = process.env.OUT || "./ui-e2e-out";
const DB = process.env.DB_URL;
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(BASE) || !/@(127\.0\.0\.1|localhost):/.test(DB || "")) { console.error("Faqat lokal"); process.exit(2); }
fs.mkdirSync(OUT + "/shots", { recursive: true });
const results = [];
const ok = (name, cond, extra = "") => { results.push({ name, pass: !!cond, extra: String(extra) }); console.log((cond ? "PASS " : "FAIL ") + name + (extra ? " — " + extra : "")); };
const sql = (q) => execFileSync("psql", [DB, "-Atqc", q], { encoding: "utf8" }).trim();
const writes = () => sql("select (select count(*) from ai_agents)||'/'||(select count(*) from ai_tasks)||'/'||(select count(*) from ai_audit_log)||'/'||(select count(*) from ai_control)");

const VIEWPORTS = [[360, 800], [390, 844], [412, 915], [768, 1024], [1366, 768], [1920, 1080]];
const PAGES = ["/", "/lidlar", "/pul", "/hisobot", "/agentlik", "/agentlik/kampaniyalar?test=1", "/agentlik/vazifalar", "/agentlik/hisobotlar",
  "/agentlik/jurnal", "/agentlik/integratsiyalar", ...["CEO", "CONTENT", "COPY", "SMM", "SEO", "TARGET", "ANALYST"].map((c) => "/agentlik/agent/" + c)];

async function login(page, email) {
  await page.goto(BASE + "/kirish");
  await page.fill("#email", email);
  await page.fill("#password", "Demo12345!");
  await Promise.all([page.waitForURL((u) => !u.pathname.startsWith("/kirish"), { timeout: 30000 }), page.click("button.btn")]);
}
const text = async (page) => (await page.textContent("body")).replace(/\s+/g, " ");

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 } });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(page.url() + " :: " + e.message));
  page.on("response", (r) => { if (r.status() >= 500) errors.push(r.status() + " " + r.url()); });
  await login(page, "owner@demo.local");
  ok("Login (owner@demo.local)", true);

  // 1. GET so'rovlari bazaga yozmaydi (P0-04)
  const before = writes();
  for (const p of PAGES) {
    const r = await page.goto(BASE + p);
    const body = await text(page);
    ok("Sahifa " + p, r.status() === 200 && !body.includes("Application error"), "HTTP " + r.status());
    ok("DEMO belgisi " + p, await page.locator("[data-demo-banner]").isVisible());
  }
  ok("Sahifalar ochilganda bazaga yozilmadi (agents/tasks/audit/control)", writes() === before, before + " → " + writes());

  // 2. Moliya: real 700 000, TEST alohida
  await page.goto(BASE + "/pul");
  let t = await text(page);
  ok("/pul real sof 700 000", t.includes("700 000"), (t.match(/[^.]{0,60}700 000[^.]{0,30}/) || [""])[0]);
  ok("/pul real ko'rinishda 50 400 000 yo'q", !t.includes("50 400 000") && !t.includes("50 000 000"));
  await page.goto(BASE + "/pul?test=1");
  t = await text(page);
  ok("/pul TEST ko'rinishi 50 400 000", t.includes("50 400 000"));
  await page.goto(BASE + "/agentlik");
  t = await text(page);
  ok("Agentlik: 50 400 000 real KPI'da yo'q", !t.includes("50 400 000"));
  const tile = await page.locator("text=Kassa sof (oy)").first().locator("..").textContent();
  ok("Agentlik kassa sof = 700 000 (CRM/Moliya bilan bir xil)", tile.includes("700 000"), tile.replace(/\s+/g, " "));
  await page.goto(BASE + "/");
  t = await text(page);
  ok("Dashboard: TEST 50 000 000 yo'q", !t.includes("50 000 000") && !t.includes("50 400 000"));
  await page.screenshot({ path: OUT + "/shots/dashboard-1366.png", fullPage: true });

  // 3. Agent kartalari: haqiqiy holat (7 ta)
  await page.goto(BASE + "/agentlik");
  const cards = await page.locator('a[href^="/agentlik/agent/"]').allTextContents();
  ok("7 agent kartasi", cards.length >= 7, cards.length);
  ok("Kartalarda holat (Tayyor/Faqat mock/Test uchun tayyor)", cards.every((c) => /Tayyor|Faqat mock|Test uchun tayyor|Ulanmagan|Bloklangan|Xato|Ishlayapti|Sozlangan|O'chirilgan/.test(c)));

  // 4. UI orqali TEST kampaniya
  await page.selectOption("select[name=kind]", "campaign");
  await page.fill("input[name=text]", "Ibrat Mebel uchun divanlar bo'yicha 7 kunlik marketing kampaniyasini tayyorlash.");
  await page.check("input[name=is_test]");
  await Promise.all([page.waitForURL(/\/agentlik\/vazifa\//, { timeout: 60000 }), page.click("text=Topshiriq berish")]);
  const code = page.url().split("/").pop().split("?")[0];
  ok("UI kampaniya yaratildi (TEST- ID)", /^TEST-/.test(code), code);
  await page.screenshot({ path: OUT + "/shots/campaign-parent.png", fullPage: true });
  // Bosqichlar fonda yuradi: COPY APPROVAL'ga yetguncha 30 s gacha kutamiz.
  let kids = "";
  for (let i = 0; i < 30; i++) {
    kids = sql(`select string_agg(c.agent_code||':'||c.status, ',' order by c.created_at) from ai_tasks c join ai_tasks p on p.id=c.parent_id where p.code='${code}'`);
    if (/COPY:APPROVAL/.test(kids) && /CONTENT:DONE/.test(kids)) break;
    await page.waitForTimeout(1000);
  }
  ok("Kampaniya bosqichlari", /COPY:APPROVAL/.test(kids) && /CONTENT:DONE/.test(kids), kids);
  await page.goto(BASE + "/agentlik");
  t = await text(page);
  ok("Tasdiq markazida Copywriter natijasi kutmoqda", t.includes("Boss tasdig'i kutilmoqda") && /TEST-IBRAT-\d{8}-\d{3}/.test(t));
  const copyCode = sql(`select c.code from ai_tasks c join ai_tasks p on p.id=c.parent_id where p.code='${code}' and c.agent_code='COPY'`);
  await page.goto(BASE + "/agentlik/vazifa/" + copyCode);
  t = await text(page);
  ok("Natija SINTETIK deb belgilangan", t.includes("SINTETIK"));
  await page.screenshot({ path: OUT + "/shots/copy-approval.png", fullPage: true });

  // 5. Real topshiriq (provider yo'q) — prompt paketi, mock EMAS
  await page.goto(BASE + "/agentlik/agent/SEO");
  await page.fill("textarea[name=text]", "Divanlar sahifasi uchun SEO reja");
  await Promise.all([page.waitForURL(/\/agentlik\/vazifa\//, { timeout: 60000 }), page.locator("form button", { hasText: "Yuborish" }).click()]);
  const seoCode = sql(`select c.code from ai_tasks c join ai_tasks p on p.id=c.parent_id where p.code='${page.url().split("/").pop().split("?")[0]}' and c.agent_code='SEO'`);
  await page.goto(BASE + "/agentlik/vazifa/" + seoCode);
  t = await text(page);
  ok("Real SEO: prompt paketi, sintetik emas", t.includes("Tayyor prompt paketi") && !t.includes("SINTETIK (mock) natija"));
  await page.screenshot({ path: OUT + "/shots/real-seo-prompt-package.png", fullPage: true });

  // 6. Viewportlar: gorizontal siljish yo'q
  for (const [w, h] of VIEWPORTS) {
    await page.setViewportSize({ width: w, height: h });
    for (const p of ["/", "/agentlik", "/agentlik/kampaniyalar?test=1", "/pul", "/hisobot", "/agentlik/agent/ANALYST"]) {
      await page.goto(BASE + p);
      const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      ok(`Viewport ${w}x${h} ${p} gorizontal siljish yo'q`, over <= 1, "ortiqcha " + over + "px");
      // Kesilgan (overflow-x-clip ostida yashiringan) element — ataylab scroll qilinadigan konteynerlardan tashqari
      const clipped = await page.evaluate(() => {
        const W = window.innerWidth;
        const scrollable = (e) => { for (let x = e.parentElement; x; x = x.parentElement) { const o = getComputedStyle(x).overflowX; if (o === "auto" || o === "scroll") return true; } return false; };
        return [...document.querySelectorAll("main *")].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.right > W + 1 && !scrollable(e); })
          .slice(0, 3).map((e) => e.tagName + "." + String(e.className).slice(0, 40));
      });
      ok(`Viewport ${w}x${h} ${p} kesilgan kontent yo'q`, clipped.length === 0, clipped.join(", "));
      await page.screenshot({ path: `${OUT}/shots/${p.replace(/[/?=]+/g, "_")}-${w}x${h}.png`, fullPage: false });
    }
  }

  // 7. 502 to'lov — 510 000 (P0-03)
  const ctx2 = await browser.newContext({ viewport: { width: 1366, height: 900 } });
  const p2 = await ctx2.newPage();
  await login(p2, "kassa@demo.local");
  await p2.goto(BASE + "/pul");
  t = await text(p2);
  ok("/pul 502 to'lov: jami 510 000", t.includes("510 000"), (t.match(/[^.]{0,40}510 000[^.]{0,20}/) || [""])[0]);
  ok("/pul 502 ta yozuv sahifalangan", /502 ta to'lov/.test(t), (t.match(/\d+ ta to'lov[^·]*·[^)]{0,30}/) || [""])[0]);
  await p2.screenshot({ path: OUT + "/shots/pul-502.png", fullPage: false });

  ok("Konsol/5xx xatolar yo'q", errors.length === 0, errors.slice(0, 5).join(" | "));
  fs.writeFileSync(OUT + "/results.json", JSON.stringify(results, null, 2));
  const fail = results.filter((r) => !r.pass).length;
  console.log(`JAMI: ${results.length - fail} PASS, ${fail} FAIL`);
  await browser.close();
  process.exit(fail ? 1 : 0);
})();
