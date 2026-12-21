import { test } from "node:test";
import assert from "node:assert/strict";
import { summarizeCash } from "../../lib/agency/kpi.ts";

test("qaytarish (in/refund) tushumdan AYIRILADI, qo'shilmaydi", () => {
  const r = summarizeCash([
    { direction: "in", kind: "advance", amount: 5_000_000 },
    { direction: "in", kind: "balance", amount: 3_000_000 },
    { direction: "in", kind: "refund", amount: 1_000_000 },
  ]);
  assert.equal(r.cashIn, 7_000_000);
  assert.equal(r.refunds, 1_000_000);
});

test("bekor qilingan to'lov hisobga kirmaydi", () => {
  const r = summarizeCash([
    { direction: "in", kind: "advance", amount: 2_000_000 },
    { direction: "in", kind: "advance", amount: 9_000_000, voided_at: "2026-12-01T00:00:00Z" },
  ]);
  assert.equal(r.cashIn, 2_000_000);
});

test("TEST buyurtma to'lovlari chiqarib tashlanadi", () => {
  const r = summarizeCash([
    { direction: "in", kind: "advance", amount: 4_000_000 },
    { direction: "in", kind: "advance", amount: 50_000_000, order_is_test: true },
    { direction: "out", kind: "factory", amount: 10_000_000, order_is_test: true },
  ]);
  assert.equal(r.cashIn, 4_000_000);
  assert.equal(r.cashOut, 0);
  assert.equal(r.testExcluded, 2);
});

test("chiqim va sof farq; bigint satr ko'rinishida kelishi", () => {
  const r = summarizeCash([
    { direction: "in", kind: "advance", amount: "6000000" },
    { direction: "out", kind: "factory", amount: "2500000" },
    { direction: "out", kind: "other", amount: 500_000 },
  ]);
  assert.deepEqual([r.cashIn, r.cashOut, r.cashNet], [6_000_000, 3_000_000, 3_000_000]);
});
