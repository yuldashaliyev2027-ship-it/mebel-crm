import { test } from "node:test";
import assert from "node:assert/strict";
import { chooseProvider, complete, geminiComplete, openAiCompatibleComplete, PROPOSED_MONTHLY_USD, realProviderStatus, remainingBudget, ProviderError, withTimeout } from "../../lib/agency/providers.ts";

const req = (over: Partial<Parameters<typeof complete>[2]> = {}) => ({
  system: "s", user: "Task ID: T\nTopshiriq: Divan kampaniyasi", agentCode: "COPY",
  signal: new AbortController().signal, timeoutMs: 1_000, ...over,
});

test("Provider holati: kalitsiz/budjetsiz — aniq sabab, soxta READY yo'q", () => {
  assert.equal(realProviderStatus({}, true).state, "PROVIDER_NOT_CONFIGURED");
  assert.equal(realProviderStatus({ AI_PROVIDER: "anthropic" }, true).state, "API_KEY_REQUIRED");
  assert.equal(realProviderStatus({ AI_PROVIDER: "anthropic", ANTHROPIC_API_KEY: "k" }, true).state, "BILLING_APPROVAL_REQUIRED");
  assert.equal(realProviderStatus({ AI_PROVIDER: "openai", OPENAI_API_KEY: "k", AI_LLM_ENABLED: "true", AI_LLM_MONTHLY_USD: "5" }, true).state, "MODEL_REQUIRED");
  assert.equal(realProviderStatus({ AI_PROVIDER: "openrouter", OPENROUTER_API_KEY: "k", AI_LLM_MODEL: "x/y", AI_LLM_ENABLED: "true", AI_LLM_MONTHLY_USD: "5" }, true).state, "READY");
  assert.equal(realProviderStatus({ AI_PROVIDER: "gemini", GEMINI_API_KEY: "k", AI_LLM_MODEL: "g" }, true).state, "BILLING_APPROVAL_REQUIRED");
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

// ---- OpenAI / OpenRouter / Gemini adapterlari: fetch soxtalashtirilgan, tarmoqqa chiqmaydi ----
const out = { summary: "Natija xulosasi", deliverables: ["a"], assumptions: [], missing_data: [], next_agent: "" };
const fakeFetch = (status: number, body: unknown, seen?: { url?: string; init?: RequestInit }) =>
  (async (url: string | URL | Request, init?: RequestInit) => {
    if (seen) { seen.url = String(url); seen.init = init; }
    return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  }) as typeof fetch;

test("Taklif etilgan oylik limit $5 (faqat taklif)", () => {
  assert.equal(PROPOSED_MONTHLY_USD, 5);
  assert.equal(realProviderStatus({ AI_PROVIDER: "openrouter", OPENROUTER_API_KEY: "k", AI_LLM_MODEL: "m" }, true).state, "BILLING_APPROVAL_REQUIRED");
});

test("OpenAI: JSON natija, token narxi env'dan, kalit header'da", async () => {
  const seen: { url?: string; init?: RequestInit } = {};
  const f = fakeFetch(200, { model: "m1", choices: [{ message: { content: JSON.stringify(out) }, finish_reason: "stop" }], usage: { prompt_tokens: 1_000_000, completion_tokens: 1_000_000 } }, seen);
  const r = await openAiCompatibleComplete(req(), "m1", "openai", { OPENAI_API_KEY: "sk-x", AI_LLM_PRICE_IN: "1", AI_LLM_PRICE_OUT: "2" }, f);
  assert.equal(seen.url, "https://api.openai.com/v1/chat/completions");
  assert.equal((seen.init?.headers as Record<string, string>).authorization, "Bearer sk-x");
  assert.equal(r.synthetic, false);
  assert.equal(r.provider, "openai");
  assert.equal(r.usd, 3);
  assert.equal(r.output.summary, "Natija xulosasi");
});

test("OpenRouter: xarajat javobdagi usage.cost'dan", async () => {
  const seen: { url?: string } = {};
  const f = fakeFetch(200, { model: "x/y", choices: [{ message: { content: "```json\n" + JSON.stringify(out) + "\n```" } }], usage: { prompt_tokens: 10, completion_tokens: 10, cost: 0.0042 } }, seen);
  const r = await openAiCompatibleComplete(req(), "x/y", "openrouter", { OPENROUTER_API_KEY: "k" }, f);
  assert.equal(seen.url, "https://openrouter.ai/api/v1/chat/completions");
  assert.equal(r.usd, 0.0042);
});

test("Narx noma'lum bo'lsa ehtiyotkor yuqori baho (budjet kam hisoblanmaydi)", async () => {
  const f = fakeFetch(200, { choices: [{ message: { content: JSON.stringify(out) } }], usage: { prompt_tokens: 1_000_000, completion_tokens: 0 } });
  const r = await openAiCompatibleComplete(req(), "m", "openai", { OPENAI_API_KEY: "k" }, f);
  assert.equal(r.usd, 10);
});

test("Gemini: generateContent, x-goog-api-key, xarajat token bo'yicha", async () => {
  const seen: { url?: string; init?: RequestInit } = {};
  const f = fakeFetch(200, { modelVersion: "g-1", candidates: [{ content: { parts: [{ text: JSON.stringify(out) }] }, finishReason: "STOP" }], usageMetadata: { promptTokenCount: 1_000_000, candidatesTokenCount: 0 } }, seen);
  const r = await geminiComplete(req(), "g-1", { GEMINI_API_KEY: "gk", AI_LLM_PRICE_IN: "0.5", AI_LLM_PRICE_OUT: "1" }, f);
  assert.match(seen.url ?? "", /generativelanguage\.googleapis\.com\/v1beta\/models\/g-1:generateContent$/);
  assert.equal((seen.init?.headers as Record<string, string>)["x-goog-api-key"], "gk");
  assert.equal(r.usd, 0.5);
  assert.equal(r.provider, "gemini");
});

test("Provider xatolari: 401 CONFIG, 429 TRANSIENT, refusal/SAFETY VALIDATION, JSON emas TRANSIENT — soxta natija yo'q", async () => {
  const kind = async (p: Promise<unknown>) => { try { await p; return "OK"; } catch (e) { return (e as ProviderError).kind; } };
  assert.equal(await kind(openAiCompatibleComplete(req(), "m", "openai", { OPENAI_API_KEY: "k" }, fakeFetch(401, {}))), "CONFIG");
  assert.equal(await kind(openAiCompatibleComplete(req(), "m", "openrouter", { OPENROUTER_API_KEY: "k" }, fakeFetch(429, {}))), "TRANSIENT");
  assert.equal(await kind(openAiCompatibleComplete(req(), "m", "openai", { OPENAI_API_KEY: "k" }, fakeFetch(200, { choices: [{ message: { content: "", refusal: "no" } }] }))), "VALIDATION");
  assert.equal(await kind(openAiCompatibleComplete(req(), "m", "openai", { OPENAI_API_KEY: "k" }, fakeFetch(200, { choices: [{ message: { content: "salom" } }] }))), "TRANSIENT");
  assert.equal(await kind(geminiComplete(req(), "g", { GEMINI_API_KEY: "k" }, fakeFetch(200, { candidates: [{ finishReason: "SAFETY" }] }))), "VALIDATION");
  assert.equal(await kind(openAiCompatibleComplete(req(), "m", "openai", {}, fakeFetch(200, {}))), "CONFIG");
});
