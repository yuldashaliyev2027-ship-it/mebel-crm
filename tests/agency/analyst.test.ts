// Marketing Analyst AI pilot sinovlari. Ishga tushirish: npm run test:agency
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { analyzeRow, buildReport, fmtKpi, parseCell, rowFromSheet, type KpiResult } from "../../lib/agency/kpi.ts";
import { assertSheetWritable, GuardError } from "../../lib/agency/guard.ts";
import { HttpError, withRetry } from "../../lib/agency/retry.ts";
import { idempotencyKey } from "../../lib/agency/ids.ts";
import { plan, review } from "../../lib/agency/ceo.ts";

const fixture = JSON.parse(readFileSync(new URL("./qa_kpi_test_only.fixture.json", import.meta.url), "utf8")) as { rows: string[][] };
const rows = fixture.rows.map((r, i) => rowFromSheet(r, i + 2));
const noSleep = async () => {};

// Sheets O..W ustunlari tartibi
const ORDER: (keyof KpiResult)[] = ["conversion", "cpl", "cpa", "cac", "roas", "roi", "netProfit", "targetGap", "targetAchievement"];

test("0. Dvigatel natijasi Google Sheets formulalari bilan 5/5 qatorda mos", () => {
  fixture.rows.forEach((raw, i) => {
    const out = analyzeRow(rows[i]);
    ORDER.forEach((k, j) => {
      const sheet = (raw[14 + j] ?? "").replace("-", "−") === "" ? "N/A" : raw[14 + j];
      const mine = fmtKpi(k, out.kpi[k]);
      // Sheets "-1" yozadi, biz "−1" (formatNumber) — raqam sifatida solishtiramiz
      const a = parseCell(sheet === "N/A" ? "" : sheet);
      const b = parseCell(mine === "N/A" ? "" : mine);
      if (a.kind === "missing" || b.kind === "missing") assert.equal(mine === "N/A", sheet === "N/A", `qator ${i + 2} ${k}: sheet=${sheet} engine=${mine}`);
      else assert.ok(a.kind === "value" && b.kind === "value" && Math.abs(a.value - b.value) < 0.001, `qator ${i + 2} ${k}: sheet=${sheet} engine=${mine}`);
    });
  });
});

test("1. Oddiy hisoblash: CPL 10 000, CPA 40 000, CAC 90 000, ROAS 5×, ROI 66,7%", () => {
  const k = analyzeRow(rows[0]).kpi;
  assert.equal(k.cpl, 10000);
  assert.equal(k.cpa, 40000);
  assert.equal(k.cac, 90000);
  assert.equal(k.roas, 5);
  assert.equal(fmtKpi("roi", k.roi), "66,7%");
  assert.equal(k.netProfit, 280000);
});

test("2. Bo'sh katak: nol deb olinmaydi, faqat hisoblanadigani hisoblanadi", () => {
  const out = analyzeRow(rows[4]);
  assert.equal(out.kpi.conversion, 0.2);
  assert.equal(out.kpi.cpl, null);
  assert.equal(out.kpi.netProfit, null);
  assert.equal(out.status, "UNVERIFIED");
  assert.ok(out.issues.some((i) => i.code === "MISSING_VALUE"));
});

test("3. Nolga bo'lish: N/A, xato emas", () => {
  const out = analyzeRow(rows[2]);
  assert.equal(out.kpi.cpl, null);
  assert.equal(out.kpi.roi, null);
  assert.equal(out.kpi.roas, 0); // 0 / 120 000 — haqiqiy nol
  assert.ok(out.issues.some((i) => i.code === "DIV_ZERO"));
});

test("4. Takroriy yozuv: aniqlanadi va jamiga ikki marta qo'shilmaydi", () => {
  const dup = [rows[0], { ...rows[0], rowNumber: 99 }];
  const rep = buildReport(dup);
  assert.ok(rep.issues.some((i) => i.code === "DUPLICATE" && i.row === 99));
  assert.equal(rep.totals.rowsCounted, 1);
  assert.equal(rep.totals.inputs.adSpend, 120000);
});

test("5. Noto'g'ri format: '12a', '1.2.3' — CONFLICT, hisobga olinmaydi", () => {
  assert.equal(parseCell("12a").kind, "invalid");
  assert.equal(parseCell("1.2.3").kind, "invalid");
  assert.deepEqual(parseCell("120 000"), { kind: "value", value: 120000 });
  const bad = { ...rows[0], values: { ...rows[0].values, adSpend: "12a" } };
  const rep = buildReport([bad]);
  assert.equal(rep.rows[0].status, "CONFLICT");
  assert.equal(rep.totals.rowsCounted, 0);
  assert.ok(rep.issues.some((i) => i.code === "INVALID_FORMAT"));
});

test("6. Ma'lumot yetishmasligi: manbasiz qator hisoblanmaydi", () => {
  const out = analyzeRow(rows[3]);
  assert.equal(out.status, "MISSING");
  assert.equal(out.kpi.cpl, null);
  assert.ok(out.issues.some((i) => i.code === "MISSING_SOURCE"));
  const rep = buildReport(rows);
  assert.equal(rep.totals.rowsCounted, 4);
  assert.equal(rep.totals.complete, false); // 5-qatorda xarajat yo'q → jami N/A
  assert.equal(rep.totals.kpi.cpl, null);
});

test("7. Ruxsatsiz yozish bloklanadi: KPI, TASKS, AGENTS — yo'q; *_TEST_ONLY — ha", () => {
  for (const r of ["KPI!A2", "TASKS!A1:P1", "AGENTS!B2", "'EXECUTIVE DASHBOARD'!A1", "KPI_TEST_ONLY_BACKUP!A1"]) {
    assert.throws(() => assertSheetWritable(r), (e: unknown) => e instanceof GuardError && e.code === "WRITE_BLOCKED", r);
  }
  assert.doesNotThrow(() => assertSheetWritable("QA_KPI_TEST_ONLY!A1"));
  assert.doesNotThrow(() => assertSheetWritable("'QA_ANALYST_REPORT_TEST_ONLY'!A1:F20"));
});

test("8. API xatoligi: 400 darhol qaytadi, 503 urinishlar tugagach xato beradi", async () => {
  let n = 0;
  await assert.rejects(withRetry(async () => { n++; throw new HttpError(400, "Bad request"); }, { sleep: noSleep }), HttpError);
  assert.equal(n, 1);
  n = 0;
  await assert.rejects(withRetry(async () => { n++; throw new HttpError(503, "Unavailable"); }, { retries: 3, sleep: noSleep }));
  assert.equal(n, 4);
});

test("9. Qayta urinish: 2 marta 429/tarmoq xatosi, 3-urinishda muvaffaqiyat; kechikish 2x", async () => {
  const waits: number[] = [];
  let n = 0;
  const v = await withRetry(
    async () => {
      n++;
      if (n === 1) throw new HttpError(429, "rate limit");
      if (n === 2) throw new Error("fetch failed");
      return "ok";
    },
    { baseMs: 100, sleep: async (ms) => { waits.push(ms); } },
  );
  assert.equal(v, "ok");
  assert.deepEqual(waits, [100, 200]);
});

test("10. Takroriy topshiriq: bir xil buyruq → bir xil kalit; boshqa kun/matn → boshqa", () => {
  const a = idempotencyKey("tg:123", "analytics", "Haftalik KPI", "2026-12-21");
  assert.equal(a, idempotencyKey("tg:123", "ANALYTICS", "  haftalik   kpi ", "2026-12-21"));
  assert.notEqual(a, idempotencyKey("tg:123", "analytics", "Haftalik KPI", "2026-12-22"));
  assert.notEqual(a, idempotencyKey("tg:123", "analytics", "Oylik KPI", "2026-12-21"));
});

test("11. CEO rejalash: kontent → CONTENT → COPY → SMM, reklama → ANALYST → TARGET (tasdiq bilan)", () => {
  const p = plan("content", "Divanlar uchun Reels");
  assert.deepEqual(p.steps.map((s) => s.agent), ["CONTENT", "COPY", "SMM"]);
  assert.deepEqual(p.steps[2].dependsOn, [2]);
  const ads = plan("task", "Instagram reklama kampaniyasi rejasi");
  assert.deepEqual(ads.steps.map((s) => s.agent), ["ANALYST", "TARGET"]);
  assert.equal(ads.steps[1].approvalRequired, true);
});

test("12. CEO sifat nazorati: tasdiqlanmagan narx/kafolat rad etiladi", () => {
  const bad = review("COPY", { summary: "Divan uchun reklama matni tayyor", deliverables: ["Atigi 2 500 000 so'm! 5 yil kafolat"] });
  assert.equal(bad.pass, false);
  assert.ok(bad.issues.some((i) => i.includes("kafolat")));
  const ok = review("COPY", { summary: "Divan uchun reklama matni tayyor", deliverables: ["Joyingizni o'lchang va DIVAN deb yozing"] });
  assert.equal(ok.pass, true);
  assert.equal(review("ANALYST", { summary: "KPI hisoblandi, manba yo'q" }).pass, false);
});
