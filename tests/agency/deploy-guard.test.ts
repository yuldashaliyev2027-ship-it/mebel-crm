import { test } from "node:test";
import assert from "node:assert/strict";
import { deploymentGuard, assertDeploymentAllowed } from "../../lib/deploy-guard.ts";

const PROD = { NEXT_PUBLIC_SUPABASE_URL: "https://eqazayzvoeehvbyqogwz.supabase.co", NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon" };
const SANDBOX = { NEXT_PUBLIC_SUPABASE_URL: "https://abcdefghijklmnopqrst.supabase.co", NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon" };

test("P0-04 Vercel preview + production baza → BLOCKED (prodga yozib bo'lmaydi)", () => {
  const g = deploymentGuard({ ...PROD, VERCEL_ENV: "preview" });
  assert.equal(g.mode, "BLOCKED");
  assert.equal(g.code, "PREVIEW_DB_IS_PRODUCTION");
  assert.equal(g.externalActionsAllowed, false);
  assert.throws(() => assertDeploymentAllowed({ ...PROD, VERCEL_ENV: "preview" }), /PREVIEW_DB_IS_PRODUCTION/);
});

test("P0-04 lokal dev + production baza → BLOCKED", () => {
  assert.equal(deploymentGuard({ ...PROD, NODE_ENV: "development" }).mode, "BLOCKED");
  assert.equal(deploymentGuard({ ...PROD }).mode, "BLOCKED"); // muhit noma'lum → production deb taxmin qilinmaydi
});

test("P0-04 baza sozlanmagan → BLOCKED, prodga fallback yo'q", () => {
  const g = deploymentGuard({ VERCEL_ENV: "preview", SUPABASE_SERVICE_ROLE_KEY: "x" });
  assert.equal(g.mode, "BLOCKED");
  assert.equal(g.code, "DB_NOT_CONFIGURED");
  assert.equal(g.dbRef, null);
  assert.match(g.message, /sozlanmagan/);
});

test("P0-04 preview + alohida baza → FULL, lekin Telegram/LLM/reklama o'chiq", () => {
  const g = deploymentGuard({ ...SANDBOX, VERCEL_ENV: "preview" });
  assert.equal(g.mode, "FULL");
  assert.equal(g.externalActionsAllowed, false);
  const local = deploymentGuard({ NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321", NEXT_PUBLIC_SUPABASE_ANON_KEY: "a", NODE_ENV: "development" });
  assert.equal(local.mode, "FULL");
  assert.equal(local.externalActionsAllowed, false);
});

test("P0-04 production → FULL, tashqi amallar boshqa qo'riqchilar ostida", () => {
  const g = deploymentGuard({ ...PROD, VERCEL_ENV: "production" });
  assert.equal(g.mode, "FULL");
  assert.equal(g.externalActionsAllowed, true);
});
