// Statik DEMO: lokal ilovaning (sintetik ma'lumot) sahifalarini HTML'ga saqlaydi.
// Skriptlar olib tashlanadi, formalar o'chiriladi, ichki havolalar mahalliy fayllarga yo'naltiriladi.
// Ishlatish: OUT=./demo-site DB_URL=postgresql://...@127.0.0.1:54322/postgres node scripts/demo/snapshot.cjs
const { chromium } = require("playwright");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const BASE = process.env.BASE || "http://127.0.0.1:3100";
const OUT = path.resolve(process.env.OUT || "./demo-site");
const DB = process.env.DB_URL;
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(BASE)) { console.error("Faqat lokal"); process.exit(2); }
const sql = (q) => execFileSync("psql", [DB, "-Atqc", q], { encoding: "utf8" }).trim().split("\n").filter(Boolean);

const AGENTS = ["CEO", "CONTENT", "COPY", "SMM", "SEO", "TARGET", "ANALYST"];
const routes = [
  ["/", "Bosh sahifa"], ["/dashboard", "Dashboard"], ["/lidlar", "Lidlar"], ["/pul", "Pul (kassa)"], ["/pul?test=1", "Pul — TEST"],
  ["/hisobot", "Hisobot"], ["/agentlik", "AI Agentlik — CEO markazi"], ["/agentlik/vazifalar", "Topshiriqlar"],
  ["/agentlik/vazifalar?test=1", "Topshiriqlar — TEST"], ["/agentlik/kampaniyalar?test=1", "Kampaniyalar (TEST)"],
  ["/agentlik/hisobotlar", "Agentlik hisobotlari"], ["/agentlik/jurnal", "Xatolar va audit"], ["/agentlik/integratsiyalar", "Integratsiyalar"],
  ...AGENTS.map((a) => ["/agentlik/agent/" + a, "Agent " + a]),
];
// Kampaniya topshiriqlari va boshqa namunaviy topshiriqlar
for (const c of sql("select code from ai_tasks where company_id = (select id from companies where name='Ibrat Mebel (DEMO)') order by created_at desc limit 60"))
  routes.push(["/agentlik/vazifa/" + c, c]);
for (const id of sql("select id from ai_reports order by created_at desc limit 5")) routes.push(["/agentlik/hisobotlar?id=" + id, "Hisobot"]);

const fileFor = (u) => {
  const url = new URL(u, BASE);
  let p = url.pathname === "/" ? "home" : url.pathname.slice(1).replace(/\//g, "__");
  if (url.search) p += "__" + url.search.slice(1).replace(/[^a-zA-Z0-9]+/g, "_");
  return p + ".html";
};

(async () => {
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  const page = await (await browser.newContext({ viewport: { width: 1366, height: 900 } })).newPage();
  await page.goto(BASE + "/kirish");
  await page.fill("#email", "owner@demo.local");
  await page.fill("#password", "Demo12345!");
  await Promise.all([page.waitForURL((u) => !u.pathname.startsWith("/kirish")), page.click("button.btn")]);

  const known = new Set(routes.map(([r]) => fileFor(r)));
  let css = "";
  const manifest = [];
  for (const [route, title] of routes) {
    const res = await page.goto(BASE + route, { waitUntil: "networkidle" });
    if (!res || res.status() !== 200) { console.log("O'TKAZILDI", route, res && res.status()); continue; }
    if (!css) {
      css = await page.evaluate(async () => {
        let out = "";
        for (const l of document.querySelectorAll('link[rel="stylesheet"]')) out += await (await fetch(l.href)).text();
        return out;
      });
    }
    const html = await page.evaluate(({ known }) => {
      const doc = document.documentElement.cloneNode(true);
      doc.querySelectorAll("script, link[rel=preload], link[rel=modulepreload], link[rel=stylesheet], next-route-announcer, noscript").forEach((n) => n.remove());
      // Formalar — faqat ko'rish: hech narsa yuborilmaydi
      doc.querySelectorAll("form").forEach((f) => { f.removeAttribute("action"); f.setAttribute("onsubmit", "return false"); });
      doc.querySelectorAll("button, input, select, textarea").forEach((b) => { b.setAttribute("disabled", ""); b.setAttribute("title", "Statik demo: amallar o'chirilgan"); });
      doc.querySelectorAll("a[href]").forEach((a) => {
        const href = a.getAttribute("href");
        if (!href.startsWith("/")) { a.setAttribute("target", "_blank"); a.setAttribute("rel", "noreferrer"); return; }
        const url = new URL(href, location.origin);
        let p = url.pathname === "/" ? "home" : url.pathname.slice(1).replace(/\//g, "__");
        if (url.search) p += "__" + url.search.slice(1).replace(/[^a-zA-Z0-9]+/g, "_");
        p += ".html";
        if (known.includes(p)) a.setAttribute("href", p);
        else { a.setAttribute("href", "#"); a.setAttribute("title", "Bu sahifa statik demoga kiritilmagan"); a.style.opacity = "0.6"; }
      });
      return "<!DOCTYPE html>\n" + doc.outerHTML;
    }, { known: [...known] });
    const banner = `<div style="position:sticky;top:0;z-index:60;background:#111827;color:#fde68a;font:600 12px system-ui;padding:6px 12px;text-align:center">STATIK DEMO SURATI — sintetik ma'lumot, tugmalar o'chirilgan. Jonli ishlash uchun alohida test baza kerak (docs/audit/PREVIEW_VALIDATION.md)</div>`;
    const out = html
      .replace("</head>", '<link rel="stylesheet" href="app.css"></head>')
      .replace(/<body([^>]*)>/, `<body$1>${banner}`);
    fs.writeFileSync(path.join(OUT, fileFor(route)), out);
    manifest.push({ route, title, file: fileFor(route) });
  }
  // Font va boshqa url(...) larni olib tashlash (tashqi so'rov bo'lmasin)
  fs.writeFileSync(path.join(OUT, "app.css"), css.replace(/url\((?!data:)[^)]*\)/g, "none"));
  fs.writeFileSync(path.join(OUT, "manifest.json"), JSON.stringify(manifest, null, 2));
  // Kirish sahifasi: nima haqiqiy, nima simulyatsiya
  const li = (m) => `<li><a href="${m.file}">${m.title.replace(/</g, "&lt;")}</a> <code>${m.route.replace(/</g, "&lt;")}</code></li>`;
  const group = (pred) => manifest.filter(pred).map(li).join("");
  fs.writeFileSync(path.join(OUT, "index.html"), `<!DOCTYPE html><html lang="uz"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Ibrat Business OS — DEMO</title><meta name="claude:search" content="Static demo snapshot of a furniture company CRM with an AI marketing agency module, built from synthetic data. Browse dashboard, cashbook, reports, seven agent cabinets, campaign plan and content calendar, task pipeline with CEO quality control and approval queue. Buttons are disabled; it is a read-only snapshot."><style>body{font:15px/1.55 system-ui,sans-serif;max-width:920px;margin:0 auto;padding:24px;color:#0f172a}
h1{font-size:24px;margin:0 0 4px}h2{font-size:17px;margin:28px 0 8px;color:#065f46}.b{background:#fde047;color:#422006;font-weight:700;padding:8px 12px;border-radius:8px}
code{font-size:12px;color:#64748b}li{margin:3px 0}a{color:#065f46}.g{display:grid;grid-template-columns:1fr 1fr;gap:6px 24px}@media(max-width:640px){.g{grid-template-columns:1fr}}
table{border-collapse:collapse;width:100%}td,th{border:1px solid #e2e8f0;padding:6px 8px;text-align:left;font-size:14px}</style></head><body>
<p class="b">🧪 DEMO / TEST — faqat sintetik ma'lumot. Production bazasi, haqiqiy mijozlar, Telegram, reklama va pullik AI ishlatilmagan.</p>
<h1>Ibrat Business OS — AI marketing agentligi (demo surati)</h1>
<p>Lokal izolyatsiyalangan bazada ishlagan ilovaning sahifalari. Tugmalar statik suratda o'chirilgan.</p>
<table><tr><th>Haqiqiy (server kodi, real hisob)</th><th>Simulyatsiya (mock)</th></tr>
<tr><td>CRM, moliya hisob-kitobi (sof 700 000 so'm), TEST izolyatsiyasi, CEO rejalash va sifat nazorati, navbat/lease/qayta urinish, audit jurnali, Analyst KPI, Boss tasdig'i bloklari</td>
<td>Content, Copywriter, SMM, SEO, Targetolog matnlari — <b>SINTETIK (mock)</b>, haqiqiy AI yozmagan. Har biri sahifada sariq belgi bilan ko'rsatilgan.</td></tr></table>
<h2>CRM va moliya</h2><ul>${group((m) => !m.route.startsWith("/agentlik"))}</ul>
<h2>AI Agentlik</h2><ul>${group((m) => m.route.startsWith("/agentlik") && !m.route.startsWith("/agentlik/vazifa/") && !m.route.startsWith("/agentlik/agent/"))}</ul>
<h2>7 agent kabineti</h2><ul>${group((m) => m.route.startsWith("/agentlik/agent/"))}</ul>
<h2>Topshiriqlar (CEO → agentlar)</h2><div class="g">${group((m) => m.route.startsWith("/agentlik/vazifa/"))}</div>
</body></html>`);
  console.log(`${manifest.length} sahifa → ${OUT}`);
  await browser.close();
})();
