// 0047_lead_rate_limit.sql uchun test: migratsiya xotiradagi Postgres'da (PGlite) sinaladi.
// PGlite loyiha paketlarida yo'q; o'rnatilmagan bo'lsa test o'tkazib yuboriladi.
// Ishga tushirish: npm i --no-save @electric-sql/pglite && node --test tests/lead-limit/lead-limit-sql.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

let PGlite = null;
try { ({ PGlite } = await import("@electric-sql/pglite")); } catch { /* o'rnatilmagan */ }
const SQL = readFileSync(new URL("../../supabase/migrations/0047_lead_rate_limit.sql", import.meta.url), "utf8");

test("lead_rate_hit: sanash, tekshiruvlar, ruxsatlar, tozalash", { skip: !PGlite && "PGlite o'rnatilmagan" }, async () => {
  const db = new PGlite();
  await db.exec("create role anon nologin; create role authenticated nologin; create role service_role nologin;");
  await db.exec(SQL);
  await db.exec(SQL); // qayta qo'llash xato bermaydi
  const hit = async (b, w) => (await db.query("select lead_rate_hit($1::text[], $2::int[]) r", [b, w])).rows[0].r;

  assert.deepEqual(await hit(["ip10m:aa", "tk1d:bb"], [600, 86400]), [1, 1]);
  assert.deepEqual(await hit(["ip10m:aa", "tk1d:bb"], [600, 86400]), [2, 2]);
  assert.deepEqual(await hit(["ip10m:cc"], [600]), [1]);
  assert.deepEqual(await hit([], []), []);

  for (const [b, w] of [[["x"], [600, 60]], [["x"], [0]], [["x"], [700000]], [[""], [600]], [["x".repeat(121)], [600]], [Array(11).fill("x"), Array(11).fill(60)]]) {
    await assert.rejects(hit(b, w));
  }

  for (const role of ["anon", "authenticated"]) {
    await db.exec(`set role ${role}`);
    await assert.rejects(db.query("select lead_rate_hit(array['x'], array[60])"));
    await assert.rejects(db.query("select * from lead_rate_hits"));
    await db.exec("reset role");
  }
  await db.exec("set role service_role");
  assert.deepEqual((await db.query("select lead_rate_hit(array['sr:1'], array[60]) r")).rows[0].r, [1]);
  await db.exec("reset role");

  await db.exec("insert into lead_rate_hits values ('old:1', now() - interval '3 days', 5)");
  for (let i = 0; i < 400; i++) await hit(["clean:" + (i % 3)], [60]);
  assert.equal((await db.query("select count(*)::int n from lead_rate_hits where bucket = 'old:1'")).rows[0].n, 0);
  await db.close();
});
