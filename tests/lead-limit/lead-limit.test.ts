// Lid limiti mantiqi uchun bazasiz testlar.
// Ishga tushirish: npm run test:lead-limit
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  LEAD_LIMITS,
  buildLimitCheck,
  checkLeadLimit,
  clientIp,
  evaluate,
  isHoneypot,
  secondsToReset,
  type HitFn,
  type LimitRule,
} from "../../lib/lead-limit.ts";

const TOKEN = "a".repeat(32);

/** Xotiradagi soxta hisoblagich — SQL'dagi lead_rate_hit bilan bir xil ishlaydi */
function fakeStore(nowRef: { ms: number }): HitFn {
  const m = new Map<string, number>();
  return async (buckets, windows) =>
    buckets.map((b, i) => {
      const start = Math.floor(nowRef.ms / 1000 / windows[i]) * windows[i];
      const k = `${b}@${start}`;
      m.set(k, (m.get(k) ?? 0) + 1);
      return m.get(k)!;
    });
}

test("bucket'larda IP, telefon va token ochiq ko'rinmaydi", () => {
  const c = buildLimitCheck({ token: TOKEN, ip: "203.0.113.7", phone: "+998901234567" });
  assert.equal(c.buckets.length, LEAD_LIMITS.length);
  for (const b of c.buckets) {
    assert.ok(!b.includes("203.0.113.7"));
    assert.ok(!b.includes("901234567"));
    assert.ok(!b.includes(TOKEN));
    assert.match(b, /^[a-z0-9]+:[a-f0-9]{32}$/);
    assert.ok(b.length <= 120);
  }
  assert.deepEqual(c.windows, LEAD_LIMITS.map((r) => r.windowSec));
});

test("bir xil kirish — bir xil bucket; boshqa token yoki IP — boshqa bucket", () => {
  const a = buildLimitCheck({ token: TOKEN, ip: "1.1.1.1", phone: null });
  const b = buildLimitCheck({ token: TOKEN, ip: "1.1.1.1", phone: null });
  const c = buildLimitCheck({ token: "b".repeat(32), ip: "1.1.1.1", phone: null });
  const d = buildLimitCheck({ token: TOKEN, ip: "2.2.2.2", phone: null });
  assert.deepEqual(a.buckets, b.buckets);
  assert.notEqual(a.buckets[0], c.buckets[0]);
  assert.notEqual(a.buckets[0], d.buckets[0]);
});

test("IP yoki telefon yo'q bo'lsa, o'sha qoidalar qo'llanmaydi", () => {
  const c = buildLimitCheck({ token: TOKEN, ip: null, phone: "" });
  assert.deepEqual(c.rules.map((r) => r.scope), ["token", "token"]);
  const p = buildLimitCheck({ token: TOKEN, ip: "  ", phone: "12" });
  assert.ok(!p.rules.some((r) => r.scope === "phone" || r.scope === "ip"));
});

test("telefon formatidan qat'i nazar bitta bucket", () => {
  const a = buildLimitCheck({ token: TOKEN, ip: null, phone: "+998 90 123 45 67" });
  const b = buildLimitCheck({ token: TOKEN, ip: null, phone: "+998901234567" });
  const ia = a.rules.findIndex((r) => r.scope === "phone");
  assert.equal(a.buckets[ia], b.buckets[ia]);
});

test("clientIp: avval x-real-ip, keyin x-forwarded-for'ning birinchisi", () => {
  assert.equal(clientIp(new Headers({ "x-real-ip": "9.9.9.9", "x-forwarded-for": "1.1.1.1" })), "9.9.9.9");
  assert.equal(clientIp(new Headers({ "x-forwarded-for": " 1.1.1.1 , 10.0.0.1" })), "1.1.1.1");
  assert.equal(clientIp(new Headers()), null);
});

test("honeypot: bo'sh maydon o'tadi, to'ldirilgani ushlanadi", () => {
  assert.equal(isHoneypot({ name: "Ali", phone: "901234567" }), false);
  assert.equal(isHoneypot({ name: "Ali", _hp: "" }), false);
  assert.equal(isHoneypot({ name: "Ali", _hp: "   " }), false);
  assert.equal(isHoneypot({ name: "Ali", _hp: "http://spam" }), true);
  assert.equal(isHoneypot({ name: "Ali", hp_website: "x" }), true);
});

test("secondsToReset SQL oynasiga mos", () => {
  assert.equal(secondsToReset(600, 0), 600);
  assert.equal(secondsToReset(600, 599_000), 1);
  assert.equal(secondsToReset(600, 600_000), 600);
  assert.equal(secondsToReset(86_400, 86_399_500), 1);
});

test("evaluate: max'gacha o'tadi, max+1 da 429 va eng uzoq Retry-After", () => {
  const rules: LimitRule[] = [
    { key: "a", scope: "ip", windowSec: 600, max: 2 },
    { key: "b", scope: "ip", windowSec: 86_400, max: 2 },
  ];
  assert.deepEqual(evaluate(rules, [2, 2], 0), { ok: true });
  assert.deepEqual(evaluate(rules, [3, 1], 0), { ok: false, retryAfter: 600, rule: "a" });
  assert.deepEqual(evaluate(rules, [3, 3], 0), { ok: false, retryAfter: 86_400, rule: "b" });
});

test("bitta IP: 20 ta so'rov o'tadi, 21-chisi to'xtaydi; boshqa IP o'tadi", async () => {
  const now = { ms: Date.UTC(2026, 11, 22, 3, 0, 0) };
  const hit = fakeStore(now);
  const opt = { now: () => now.ms };
  for (let i = 0; i < 20; i++) {
    const r = await checkLeadLimit({ token: TOKEN, ip: "5.5.5.5", phone: `+99890000${String(i).padStart(4, "0")}` }, hit, opt);
    assert.equal(r.ok, true, `so'rov ${i + 1}`);
  }
  const blocked = await checkLeadLimit({ token: TOKEN, ip: "5.5.5.5", phone: "+998911111111" }, hit, opt);
  assert.deepEqual(blocked, { ok: false, retryAfter: 600, rule: "ip10m" });
  const other = await checkLeadLimit({ token: TOKEN, ip: "6.6.6.6", phone: "+998922222222" }, hit, opt);
  assert.equal(other.ok, true);
});

test("10 daqiqa o'tgach IP limiti qayta ochiladi, kunlik limit (100) esa ushlab turadi", async () => {
  const now = { ms: Date.UTC(2026, 11, 22, 0, 0, 0) };
  const hit = fakeStore(now);
  const opt = { now: () => now.ms };
  let passed = 0;
  for (let w = 0; w < 6; w++) {
    for (let i = 0; i < 20; i++) {
      const r = await checkLeadLimit({ token: TOKEN, ip: "7.7.7.7", phone: null }, hit, opt);
      if (r.ok) passed++;
    }
    now.ms += 600_000;
  }
  assert.equal(passed, 100);
});

test("bitta telefondan soatiga 3 ta, 4-chisi to'xtaydi", async () => {
  const now = { ms: Date.UTC(2026, 11, 22, 3, 0, 0) };
  const hit = fakeStore(now);
  const opt = { now: () => now.ms };
  const res = [];
  for (let i = 0; i < 4; i++) res.push(await checkLeadLimit({ token: TOKEN, ip: `8.8.8.${i}`, phone: "+998901234567" }, hit, opt));
  assert.deepEqual(res.map((r) => r.ok), [true, true, true, false]);
  assert.deepEqual(res[3], { ok: false, retryAfter: 3_600, rule: "ph1h" });
});

test("butun havola: 10 daqiqada 120 tadan keyin to'xtaydi (har xil IP bo'lsa ham)", async () => {
  const now = { ms: Date.UTC(2026, 11, 22, 3, 0, 0) };
  const hit = fakeStore(now);
  const opt = { now: () => now.ms };
  let passed = 0;
  for (let i = 0; i < 130; i++) {
    const r = await checkLeadLimit({ token: TOKEN, ip: `10.0.${i >> 8}.${i & 255}`, phone: null }, hit, opt);
    if (r.ok) passed++;
  }
  assert.equal(passed, 120);
});

test("hisoblagich xato bersa yoki noto'g'ri javob qaytarsa — lid o'tkaziladi (fail-open)", async () => {
  const warn = console.warn;
  console.warn = () => {};
  try {
    const input = { token: TOKEN, ip: "1.2.3.4", phone: null };
    assert.deepEqual(await checkLeadLimit(input, async () => { throw new Error("ADMIN_CONFIGURATION_REQUIRED"); }), { ok: true, degraded: true });
    assert.deepEqual(await checkLeadLimit(input, async () => null), { ok: true, degraded: true });
    assert.deepEqual(await checkLeadLimit(input, async () => [1]), { ok: true, degraded: true });
    const bad = (async () => ["1", "2", "3", "4"]) as unknown as HitFn;
    assert.deepEqual(await checkLeadLimit(input, bad), { ok: true, degraded: true });
  } finally {
    console.warn = warn;
  }
});
