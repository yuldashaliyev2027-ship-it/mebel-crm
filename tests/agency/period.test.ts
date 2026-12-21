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
