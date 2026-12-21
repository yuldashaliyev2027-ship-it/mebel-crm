import { test } from "node:test";
import assert from "node:assert/strict";
import { chooseProvider, complete, realProviderStatus, remainingBudget, ProviderError, withTimeout } from "../../lib/agency/providers.ts";

const req = (over: Partial<Parameters<typeof complete>[2]> = {}) => ({
  system: "s", user: "Task ID: T\nTopshiriq: Divan kampaniyasi", agentCode: "COPY",
  signal: new AbortController().signal, timeoutMs: 1_000, ...over,
});

test("Provider holati: kalitsiz/budjetsiz — aniq sabab, soxta READY yo'q", () => {
  assert.equal(realProviderStatus({}, true).state, "PROVIDER_NOT_CONFIGURED");
  assert.equal(realProviderStatus({ AI_PROVIDER: "anthropic" }, true).state, "API_KEY_REQUIRED");
  assert.equal(realProviderStatus({ AI_PROVIDER: "anthropic", ANTHROPIC_API_KEY: "k" }, true).state, "BILLING_APPROVAL_REQUIRED");
  assert.equal(realProviderStatus({ AI_PROVIDER: "openai", OPENAI_API_KEY: "k", AI_LLM_ENABLED: "true", AI_LLM_MONTHLY_USD: "5" }, true).state, "NOT_IMPLEMENTED");
  assert.equal(realProviderStatus({ AI_PROVIDER: "anthropic", ANTHROPIC_API_KEY: "k", AI_LLM_ENABLED: "true", AI_LLM_MONTHLY_USD: "5" }, false).state, "BLOCKED_ENVIRONMENT");
  assert.equal(realProviderStatus({ AI_PROVIDER: "anthropic", ANTHROPIC_API_KEY: "k", AI_LLM_ENABLED: "true", AI_LLM_MONTHLY_USD: "5" }, true).state, "READY");
});

test("Mock faqat TEST topshiriq uchun; real topshiriq mock olmaydi", () => {
  assert.equal(chooseProvider({}, { isTest: true, externalActionsAllowed: true }).use, "mock");
  assert.equal(chooseProvider({}, { isTest: true, externalActionsAllowed: true }).status.state, "MOCK_ONLY");
  assert.equal(chooseProvider({}, { isTest: false, externalActionsAllowed: true }).use, null);
});

test("P1-06 mock: oddiy javob sintetik va pulsiz", async () => {
  const r = await complete("mock", null, req());
  assert.equal(r.synthetic, true);
  assert.equal(r.usd, 0);
  assert.match(String(r.output.summary), /SINTETIK/);
});

test("P1-06 mock: sekin javob muddat ichida", async () => {
  const r = await complete("mock", null, req({ simulate: "slow", timeoutMs: 1_000 }));
  assert.equal(r.provider, "mock");
});

test("P1-06 mock: timeout → ProviderError(TIMEOUT), AbortController ishlaydi", async () => {
  await assert.rejects(complete("mock", null, req({ simulate: "timeout", timeoutMs: 50 })), (e: unknown) => e instanceof ProviderError && e.kind === "TIMEOUT");
});

test("P1-06 mock: xizmat yo'q → TRANSIENT (qayta urinish mumkin)", async () => {
  await assert.rejects(complete("mock", null, req({ simulate: "unavailable" })), (e: unknown) => e instanceof ProviderError && e.kind === "TRANSIENT");
});

test("P1-06 tashqi to'xtatish (interruption) → TIMEOUT", async () => {
  const ac = new AbortController();
  const p = withTimeout((s) => new Promise((res, rej) => { s.addEventListener("abort", () => rej(new Error("x"))); setTimeout(res, 500); }), 5_000, ac.signal);
  setTimeout(() => ac.abort(), 10);
  await assert.rejects(p, (e: unknown) => e instanceof ProviderError && e.kind === "TIMEOUT");
});

test("P1-06 ishchi budjeti: 60 s cron chegarasidan oldin to'xtaydi", () => {
  const start = 1_000_000;
  const deadline = start + 50_000;
  assert.equal(remainingBudget(deadline, start), 45_000);
  assert.equal(remainingBudget(deadline, start + 49_000), 0);
});

test("Noma'lum provider → CONFIG xato (soxta muvaffaqiyat yo'q)", async () => {
  await assert.rejects(complete("gemini", null, req()), (e: unknown) => e instanceof ProviderError && e.kind === "CONFIG");
});
