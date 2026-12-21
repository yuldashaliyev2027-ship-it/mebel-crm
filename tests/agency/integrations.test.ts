import { test } from "node:test";
import assert from "node:assert/strict";
import { integrationRows } from "../../lib/agency/integrations.ts";

const SECRET = "sk-super-secret-value-123";
test("Integratsiyalar: holat env nomlaridan, qiymat hech qachon chiqmaydi", () => {
  const env = { NEXT_PUBLIC_SUPABASE_URL: "http://x", NEXT_PUBLIC_SUPABASE_ANON_KEY: "a", OPENROUTER_API_KEY: SECRET, AI_PROVIDER: "openrouter", TELEGRAM_BOT_TOKEN: SECRET };
  const rows = integrationRows(env, { externalActionsAllowed: false });
  assert.ok(!JSON.stringify(rows).includes(SECRET), "kalit qiymati chiqib ketdi");
  const by = Object.fromEntries(rows.map((r) => [r.id, r]));
  assert.equal(by.supabase.state, "on");
  assert.equal(by.supabase_admin.state, "off");
  assert.equal(by.ai.state, "partial");
  assert.match(by.ai.note, /openrouter ✓/);
  assert.match(by.ai.note, /\$5/);
  assert.equal(by.telegram.state, "partial");
  assert.match(by.telegram.note, /TELEGRAM_WEBHOOK_SECRET yo'q/);
  assert.match(integrationRows({}, { externalActionsAllowed: false }).find((r) => r.id === "telegram")!.note, /TELEGRAM_BOT_TOKEN o'rnatilmagan/);
  for (const id of ["meta_ads", "google_ads", "publish", "backup"]) assert.equal(by[id].state, "off", id);
});
test("Integratsiyalar: preview'da AI va Telegram 'bloklangan', prod'da tayyor", () => {
  const env = { AI_PROVIDER: "openai", OPENAI_API_KEY: "k", AI_LLM_MODEL: "m", AI_LLM_ENABLED: "true", AI_LLM_MONTHLY_USD: "5", TELEGRAM_BOT_TOKEN: "t", TELEGRAM_WEBHOOK_SECRET: "s" };
  const pv = Object.fromEntries(integrationRows(env, { externalActionsAllowed: false }).map((r) => [r.id, r.state]));
  assert.equal(pv.ai, "blocked");
  assert.equal(pv.telegram, "blocked");
  const pr = Object.fromEntries(integrationRows(env, { externalActionsAllowed: true }).map((r) => [r.id, r.state]));
  assert.equal(pr.ai, "on");
  assert.equal(pr.telegram, "on");
});
