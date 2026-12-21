import { test } from "node:test";
import assert from "node:assert/strict";
import { periodBounds, addDays, isIsoDate } from "../../lib/period.ts";

const inside = (ts: string, from: string, to: string) => {
  const b = periodBounds(from, to);
  const t = Date.parse(ts);
  return t >= Date.parse(b.fromIso) && t < Date.parse(b.toIsoExclusive);
};

test("P0-03 kun oxiri 23:59:59.999 davrga kiradi, keyingi kun 00:00 kirmaydi", () => {
  assert.equal(inside("2025-03-06T23:59:59.999+05:00", "2025-03-06", "2025-03-06"), true);
  assert.equal(inside("2025-03-06T23:59:59.5+05:00", "2025-03-06", "2025-03-06"), true);
  assert.equal(inside("2025-03-07T00:00:00+05:00", "2025-03-06", "2025-03-06"), false);
  assert.equal(inside("2025-03-06T00:00:00+05:00", "2025-03-06", "2025-03-06"), true);
});

test("P0-03 oy va yil oxiri (Toshkent vaqti, UTC emas)", () => {
  assert.equal(periodBounds("2025-03-01", "2025-03-31").toIsoExclusive, "2025-03-31T19:00:00.000Z");
  assert.equal(inside("2025-12-31T23:59:59.999+05:00", "2025-12-01", "2025-12-31"), true);
  assert.equal(inside("2026-01-01T00:00:00+05:00", "2025-12-01", "2025-12-31"), false);
  assert.equal(addDays("2024-02-28", 1), "2024-02-29");
  assert.equal(addDays("2025-12-31", 1), "2026-01-01");
});

test("P0-03 noto'g'ri oraliq rad etiladi", () => {
  assert.throws(() => periodBounds("2025-03-05", "2025-03-01"));
  assert.throws(() => periodBounds("2025-13-01", "2025-13-02"));
  assert.equal(isIsoDate("2025-02-30"), false);
  assert.equal(isIsoDate("2024-02-29"), true);
});

import { namedPeriod, periodFromWord } from "../../lib/period.ts";
test("Nomli davrlar: bugun/kecha/7/30/oy/o'tgan oy/yil/oraliq", () => {
  const t = "2026-03-01";
  assert.deepEqual([namedPeriod("today", t).from, namedPeriod("today", t).to], [t, t]);
  assert.deepEqual([namedPeriod("yesterday", t).from], ["2026-02-28"]);
  assert.deepEqual([namedPeriod("7d", t).from, namedPeriod("7d", t).to], ["2026-02-23", t]);
  assert.equal(namedPeriod("30d", t).from, "2026-01-31");
  assert.deepEqual([namedPeriod("month", t).from, namedPeriod("month", t).to], ["2026-03-01", t]);
  assert.deepEqual([namedPeriod("prev_month", t).from, namedPeriod("prev_month", t).to], ["2026-02-01", "2026-02-28"]);
  assert.deepEqual([namedPeriod("prev_month", "2024-03-15").to], ["2024-02-29"]);
  assert.equal(namedPeriod("year", t).from, "2026-01-01");
  assert.deepEqual([namedPeriod("custom", t, { from: "2026-01-05", to: "2026-01-10" }).from], ["2026-01-05"]);
  assert.equal(namedPeriod("custom", t, { from: "2026-01-10", to: "2026-01-05" }).key, "month");
  assert.equal(namedPeriod("custom", t, { from: "2026-02-30", to: "2026-03-01" }).key, "month");
  assert.equal(namedPeriod("nimadir", t).key, "month");
  assert.deepEqual(["bugun", "kecha", "7", "30", "o'tgan", "yil", ""].map(periodFromWord), ["today", "yesterday", "7d", "30d", "prev_month", "year", "month"]);
});
