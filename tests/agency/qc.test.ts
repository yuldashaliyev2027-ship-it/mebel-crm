import { test } from "node:test";
import assert from "node:assert/strict";
import { validateOutput, contentTypeFor, extractMoney } from "../../lib/agency/qc.ts";
import { review } from "../../lib/agency/ceo.ts";

const analyst = {
  summary: "2026-12-01 – 2026-12-21: 12 ta lid, 3 tasi sotuvga aylangan; kassaga 800 000 so'm tushgan.",
  metrics: { cashIn: 800000 }, sources: ["Supabase CRM: crm_period_metrics"], data_status: "VERIFIED", is_test: false,
};

test("P1-01 Analyst ichki 800 000 so'm daromad → PASS (narx emas, o'lchov)", () => {
  const v = validateOutput({ agent: "ANALYST", contentType: contentTypeFor("ANALYST"), output: analyst, taskIsTest: false, trustedProducer: true });
  assert.equal(v.contentType, "INTERNAL_ANALYTICS");
  assert.equal(v.pass, true, JSON.stringify(v.issues));
});

test("P1-01 CEO yakuni (ichki xulosa) Analyst summasi bilan → PASS (avval 3 marta FAILED edi)", () => {
  const r = review("CEO", { summary: "Boss topshirig'i bajarildi: Analyst: kassaga 800 000 so'm tushgan", deliverables: [{ summary: "kassaga 800 000 so'm" }], sources: ["IBRAT-1"] });
  assert.equal(r.pass, true, r.issues.join("; "));
});

test("P1-01 reklamada tasdiqlanmagan narx → BLOCKED, qayta urinilmaydi", () => {
  const v = validateOutput({ agent: "TARGET", contentType: "ADVERTISEMENT", output: { summary: "Reklama matni tayyor bo'ldi", deliverables: ["Divan atigi 2 500 000 so'm!"] }, taskIsTest: true });
  assert.equal(v.pass, false);
  assert.equal(v.retryable, false);
  assert.equal(v.issues[0].code, "UNVERIFIED_PRICE");
});

test("P1-01 katalogdagi tasdiqlangan narx → PASS", () => {
  const v = validateOutput({
    agent: "COPY", contentType: "PUBLIC_MARKETING_COPY",
    output: { summary: "Divan uchun matn tayyor", deliverables: ["Milano divani — 4 900 000 so'm"] },
    facts: [{ kind: "price", amount: 4_900_000, source: "catalog:products/abc" }], taskIsTest: false,
  });
  assert.equal(v.pass, true, JSON.stringify(v.issues));
});

test("P1-01 soxta chegirma → BLOCKED; agent o'z 'faktini' bera olmaydi", () => {
  const v = validateOutput({
    agent: "SMM", contentType: "PUBLIC_MARKETING_COPY",
    output: { summary: "Aksiya posti tayyor", deliverables: ["Bugun 30% chegirma!"] },
    facts: [{ kind: "discount", percent: 30, source: "agent:SMM" }], taskIsTest: false,
  });
  assert.equal(v.pass, false);
  assert.ok(v.issues.some((i) => i.code === "UNVERIFIED_DISCOUNT"));
  const self = validateOutput({ agent: "COPY", contentType: "PUBLIC_MARKETING_COPY", output: { summary: "Matn tayyor bo'ldi", data_status: "VERIFIED", deliverables: ["Salom"] }, taskIsTest: false });
  assert.ok(self.issues.some((i) => i.code === "SELF_VERIFIED"));
});

test("P1-01 TEST KPI faqat TEST topshiriqda o'tadi", () => {
  const out = { ...analyst, is_test: true };
  assert.equal(validateOutput({ agent: "ANALYST", contentType: "KPI_REPORT", output: out, taskIsTest: true, trustedProducer: true }).pass, true);
  const real = validateOutput({ agent: "ANALYST", contentType: "KPI_REPORT", output: out, taskIsTest: false, trustedProducer: true });
  assert.equal(real.pass, false);
  assert.equal(real.issues[0].code, "TEST_IN_REAL");
});

test("P1-01 summa ajratish: probel, nuqta, vergul formatlari", () => {
  assert.deepEqual(extractMoney("1 500 000 so'm, 2.300.000 sum va 900000 UZS"), [1_500_000, 2_300_000, 900_000]);
});
