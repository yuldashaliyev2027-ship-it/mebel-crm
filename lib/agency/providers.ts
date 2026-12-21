// Yagona AI provider adapteri (QA audit: 7 agent, P1-06). Konfiguratsiya orqali tanlanadi, kalitlar
// faqat environment variables'dan; kodda yoki logda kalit yo'q.
//
//   AI_PROVIDER=anthropic|openai|gemini|openrouter   (bo'sh → PROVIDER_NOT_CONFIGURED)
//   ANTHROPIC_API_KEY / OPENAI_API_KEY / GEMINI_API_KEY / OPENROUTER_API_KEY
//   AI_LLM_ENABLED=true + AI_LLM_MONTHLY_USD>0          (yo'q → BILLING_APPROVAL_REQUIRED, Boss qarori)
//   AI_LLM_MODEL (ixtiyoriy)
//
// Mock provider: pulsiz, deterministik, faqat TEST topshiriqlar uchun. Natijasi `synthetic: true`
// bilan belgilanadi va hech qachon "real bajarildi" deb hisoblanmaydi.
// Haqiqiy chaqiruvlar: Anthropic (SDK), OpenAI va OpenRouter (OpenAI-mos /chat/completions), Gemini
// (generateContent). OpenAI/Gemini/OpenRouter uchun AI_LLM_MODEL majburiy (model nomi taxmin qilinmaydi).
// Narx: Anthropic — jadvaldan; OpenRouter — javobdagi usage.cost; OpenAI/Gemini — AI_LLM_PRICE_IN/OUT
// ($/1M token) yoki ehtiyotkor yuqori baho (budjet kam emas, ko'p hisoblanadi).
// Taklif etilgan oylik limit: PROPOSED_MONTHLY_USD ($5). U faqat TAKLIF — AI_LLM_ENABLED=true va
// AI_LLM_MONTHLY_USD Boss tasdig'idan keyin Vercel env'ga qo'yilmaguncha hech qanday pullik chaqiruv yo'q.

export type ProviderId = "anthropic" | "openai" | "gemini" | "openrouter" | "mock";
export type ProviderState =
  | "READY"
  | "PROVIDER_NOT_CONFIGURED"
  | "API_KEY_REQUIRED"
  | "BILLING_APPROVAL_REQUIRED"
  | "NOT_IMPLEMENTED"
  | "MODEL_REQUIRED"
  | "BLOCKED_ENVIRONMENT"
  | "MOCK_ONLY";

// Faqat TEST topshiriqlarida (input.mock_simulate): ishchi va CEO QC xatti-harakatini sinash uchun
export const MOCK_SIMULATIONS = ["slow", "timeout", "unavailable", "internal_800k", "unverified_price"] as const;
export type MockSimulation = (typeof MOCK_SIMULATIONS)[number];

export type CompletionRequest = {
  system: string;
  user: string;
  agentCode: string;
  signal: AbortSignal;
  timeoutMs: number;
  /** faqat mock: xatolik simulyatsiyasi */
  simulate?: MockSimulation;
};
export type CompletionResult = { output: Record<string, unknown>; usd: number; model: string; provider: ProviderId; synthetic: boolean };

export class ProviderError extends Error {
  kind: "TRANSIENT" | "TIMEOUT" | "CONFIG" | "VALIDATION";
  constructor(kind: ProviderError["kind"], message: string) {
    super(message);
    this.kind = kind;
    this.name = "ProviderError";
  }
}

type Env = Record<string, string | undefined>;
const KEY_VAR: Record<Exclude<ProviderId, "mock">, string> = {
  anthropic: "ANTHROPIC_API_KEY", openai: "OPENAI_API_KEY", gemini: "GEMINI_API_KEY", openrouter: "OPENROUTER_API_KEY",
};
const DEFAULT_MODEL: Record<Exclude<ProviderId, "mock">, string> = {
  anthropic: "claude-opus-5-5", openai: "", gemini: "", openrouter: "",
};
/** Boss tasdig'iga taklif: oylik AI xarajati chegarasi (USD). Avtomatik yoqilmaydi. */
export const PROPOSED_MONTHLY_USD = 5;
/** Narxi noma'lum model uchun ehtiyotkor baho ($/1M token) — budjet past baholanmasin */
const FALLBACK_PRICE: [number, number] = [10, 40];
export const PROVIDER_IDS = ["anthropic", "openai", "gemini", "openrouter"] as const;
export const keyVarOf = (p: Exclude<ProviderId, "mock">) => KEY_VAR[p];
// $ / 1M token (kirish, chiqish)
const PRICE: Record<string, [number, number]> = {
  "claude-opus-5-5": [4, 20], "claude-sonnet-5-5": [2, 10], "claude-haiku-5-5": [0.1, 0.5],
};

export type ProviderStatus = { provider: ProviderId | null; state: ProviderState; model: string | null; monthlyUsd: number; reason: string };

/** Haqiqiy (pullik) provider holati — tashqi chaqiruvga ruxsat borligi alohida (deploy guard) */
export function realProviderStatus(env: Env, externalActionsAllowed: boolean): ProviderStatus {
  const id = (env.AI_PROVIDER || (env.ANTHROPIC_API_KEY ? "anthropic" : "")).toLowerCase() as ProviderId | "";
  const monthlyUsd = Number(env.AI_LLM_MONTHLY_USD || 0);
  if (!id || !(id in KEY_VAR)) return { provider: null, state: "PROVIDER_NOT_CONFIGURED", model: null, monthlyUsd, reason: "AI_PROVIDER tanlanmagan" };
  const p = id as Exclude<ProviderId, "mock">;
  const model = env.AI_LLM_MODEL || DEFAULT_MODEL[p] || null;
  if (!env[KEY_VAR[p]]) return { provider: p, state: "API_KEY_REQUIRED", model, monthlyUsd, reason: `${KEY_VAR[p]} o'rnatilmagan` };
  if (!model) return { provider: p, state: "MODEL_REQUIRED", model, monthlyUsd, reason: `AI_LLM_MODEL kerak (${p} uchun model nomi taxmin qilinmaydi)` };
  if (env.AI_LLM_ENABLED !== "true" || monthlyUsd <= 0) {
    return { provider: p, state: "BILLING_APPROVAL_REQUIRED", model, monthlyUsd, reason: "AI_LLM_ENABLED=true va AI_LLM_MONTHLY_USD>0 — Boss tasdig'i kerak" };
  }
  if (!externalActionsAllowed) return { provider: p, state: "BLOCKED_ENVIRONMENT", model, monthlyUsd, reason: "Preview/dev muhitda pullik AI chaqirilmaydi" };
  return { provider: p, state: "READY", model, monthlyUsd, reason: "Tayyor" };
}

/** Topshiriq uchun provider: real topshiriq → faqat haqiqiy provider; TEST → haqiqiy tayyor bo'lmasa mock */
export function chooseProvider(env: Env, opts: { isTest: boolean; externalActionsAllowed: boolean }):
  { use: ProviderId | null; status: ProviderStatus } {
  const st = realProviderStatus(env, opts.externalActionsAllowed);
  if (st.state === "READY" && !(opts.isTest && env.AI_TEST_USE_MOCK !== "false")) return { use: st.provider, status: st };
  if (opts.isTest) return { use: "mock", status: { ...st, state: st.state === "READY" ? "READY" : "MOCK_ONLY" } };
  return { use: null, status: st };
}

// ---------------------------------------------------------------------
// Vaqt chegarasi: AbortController + umumiy muddat
// ---------------------------------------------------------------------
export function withTimeout<T>(fn: (signal: AbortSignal) => Promise<T>, timeoutMs: number, outer?: AbortSignal): Promise<T> {
  const ac = new AbortController();
  const onOuter = () => ac.abort(outer?.reason ?? new Error("bekor qilindi"));
  if (outer?.aborted) onOuter();
  outer?.addEventListener("abort", onOuter, { once: true });
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, rej) => {
    timer = setTimeout(() => {
      ac.abort(new Error("timeout"));
      rej(new ProviderError("TIMEOUT", `AI javobi ${Math.round(timeoutMs / 1000)} s ichida kelmadi (timeout)`));
    }, Math.max(1, timeoutMs));
  });
  const aborted = new Promise<never>((_, rej) => {
    ac.signal.addEventListener("abort", () => rej(new ProviderError("TIMEOUT", "Ishlov to'xtatildi (abort)")), { once: true });
  });
  return Promise.race([fn(ac.signal), timeout, aborted]).finally(() => {
    clearTimeout(timer);
    outer?.removeEventListener("abort", onOuter);
  });
}

/** Ishchi muddati: cron chegarasidan (60 s) oldin to'xtash uchun qolgan vaqt */
export function remainingBudget(deadlineAt: number, now = Date.now(), reserveMs = 5_000): number {
  return Math.max(0, deadlineAt - now - reserveMs);
}

// ---------------------------------------------------------------------
// Mock (sintetik) provider — pulsiz, deterministik
// ---------------------------------------------------------------------
const MOCK_DELIVERABLES: Record<string, (task: string) => string[]> = {
  CONTENT: (t) => [`Auditoriya: uy jihozlayotgan oilalar (25–45 yosh), Toshkent`, `Asosiy xabar: qulay va mustahkam divan — ${t}`, "Kanallar: Instagram Reels, Telegram kanal", "CTA: o'lcham va rang tanlash uchun yozing", "O'lchov: 7 kunda yozilgan so'rovlar soni"],
  COPY: () => ["A variant: «Kechqurun butun oila bir divanda. O'lchamingizni yozing — mos variantni tanlab beramiz.»", "B variant: «Divan tanlash qiyinmi? 3 ta savol — va sizga mos model tayyor.»", "Hook: «Divaningiz necha yoshda?»"],
  SMM: () => ["1-kun: Reels — divan yig'ilishi (15 s)", "2-kun: Stories so'rovnoma — rang tanlash", "3-kun: karusel — 3 xil o'lcham", "4-kun: mijoz savollariga javob (FAQ)", "5-kun: Reels — mato parvarishi", "6-kun: jonli efir e'loni", "7-kun: haftalik xulosa posti", "Nashr — faqat Boss tasdig'idan keyin"],
  SEO: () => ["Kalit so'zlar: divan toshkent, burchak divan, yumshoq mebel", "Google Business Profile: 'Divanlar' bo'limi va rasmlar", "Mahsulot sahifalari uchun sarlavha shablonlari"],
  TARGET: () => ["Auditoriya A: Toshkent, 25–45, 'uy jihozlari' qiziqishi", "Auditoriya B: shu sahifaga o'xshash (lookalike)", "A/B: 2 kreativ × 2 auditoriya, bitta o'zgaruvchi", "Kunlik budjet: TAKLIF — Boss belgilaydi (summa ko'rsatilmadi)", "To'xtatish mezoni: 3 kunda lid narxi bazadan 50% yuqori bo'lsa", "Akkauntda hech narsa yoqilmaydi"],
};

export async function mockComplete(req: CompletionRequest): Promise<CompletionResult> {
  if (req.simulate === "unavailable") throw new ProviderError("TRANSIENT", "Mock provider: xizmat vaqtincha mavjud emas (503)");
  const wait = req.simulate === "timeout" ? req.timeoutMs + 1_000 : req.simulate === "slow" ? Math.min(200, req.timeoutMs / 2) : 5;
  await new Promise<void>((resolve, reject) => {
    const t = setTimeout(resolve, wait);
    req.signal.addEventListener("abort", () => { clearTimeout(t); reject(new ProviderError("TIMEOUT", "Mock: abort")); }, { once: true });
  });
  const task = (req.user.match(/Topshiriq: (.*)/)?.[1] ?? "").slice(0, 120);
  const items = (MOCK_DELIVERABLES[req.agentCode] ?? (() => [`${req.agentCode}: sintetik natija`]))(task);
  // Ichki ko'rsatkich (reklama narxi emas) — CEO QC bloklamasligi kerak
  if (req.simulate === "internal_800k") items.unshift("Ichki ko'rsatkich: o'tgan hafta divan buyurtmalari jami 800 000 so'm (CRM, ichki hisob)");
  // Tasdiqlanmagan reklama narxi — CEO QC bloklashi kerak
  if (req.simulate === "unverified_price") items.unshift("Aksiya! Divan \"Milano\" endi atigi 3 900 000 so'm — shoshiling!");
  return {
    output: {
      summary: `🧪 SINTETIK (mock) natija — ${req.agentCode}: ${task}`.slice(0, 300),
      deliverables: items,
      assumptions: ["Mock provider: haqiqiy AI chaqirilmadi, matn shablondan"],
      missing_data: ["Haqiqiy AI natijasi uchun provider va Boss tasdiqlagan budjet kerak"],
      next_agent: "",
      synthetic: true,
    },
    usd: 0,
    model: "mock-1",
    provider: "mock",
    synthetic: true,
  };
}

// ---------------------------------------------------------------------
// Anthropic (haqiqiy, pullik) — faqat READY holatda chaqiriladi
// ---------------------------------------------------------------------
const OUTPUT_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["summary", "deliverables", "assumptions", "missing_data", "next_agent"],
  properties: {
    summary: { type: "string" },
    deliverables: { type: "array", items: { type: "string" } },
    assumptions: { type: "array", items: { type: "string" } },
    missing_data: { type: "array", items: { type: "string" } },
    next_agent: { type: "string" },
  },
} as const;

export async function anthropicComplete(req: CompletionRequest, model: string): Promise<CompletionResult> {
  const { default: Anthropic } = await import("@anthropic-ai/sdk");
  // SDK o'z qayta urinishlari o'chiq: qayta urinishni navbat (backoff, lease) boshqaradi
  const client = new Anthropic({ timeout: req.timeoutMs, maxRetries: 0 });
  let res;
  try {
    res = await client.beta.messages.create(
      {
        model,
        max_tokens: 8000,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        system: req.system,
        output_config: { effort: "medium", format: { type: "json_schema", schema: OUTPUT_SCHEMA } },
        messages: [{ role: "user", content: req.user }],
      },
      { signal: req.signal, timeout: req.timeoutMs },
    );
  } catch (e) {
    const status = (e as { status?: number }).status;
    if (status === 401 || status === 403) throw new ProviderError("CONFIG", `Provider rad etdi (HTTP ${status}) — kalit/ruxsatni tekshiring`);
    if (status === 400) throw new ProviderError("VALIDATION", `So'rov noto'g'ri (HTTP 400)`);
    if (req.signal.aborted) throw new ProviderError("TIMEOUT", "AI chaqiruvi to'xtatildi (timeout)");
    throw new ProviderError("TRANSIENT", `Provider vaqtincha xato: ${status ?? (e instanceof Error ? e.message : "noma'lum")}`);
  }
  if (res.stop_reason === "refusal") throw new ProviderError("VALIDATION", "Model so'rovni rad etdi (refusal)");
  if (res.stop_reason === "max_tokens") throw new ProviderError("TRANSIENT", "Javob uzilib qoldi (max_tokens)");
  const text = res.content.map((b) => (b.type === "text" ? b.text : "")).join("");
  let output: Record<string, unknown>;
  try {
    output = JSON.parse(text) as Record<string, unknown>;
  } catch {
    throw new ProviderError("TRANSIENT", "Model JSON qaytarmadi");
  }
  const [pin, pout] = PRICE[res.model] ?? PRICE[model] ?? [4, 20];
  const usd = (res.usage.input_tokens * pin + res.usage.output_tokens * pout) / 1_000_000;
  return { output: { ...output, _model: res.model }, usd, model: res.model, provider: "anthropic", synthetic: false };
}

// ---------------------------------------------------------------------
// OpenAI, OpenRouter (OpenAI-mos) va Gemini — fetch orqali, kalit faqat env'dan
// ---------------------------------------------------------------------
type Fetch = typeof fetch;
const JSON_INSTRUCTION =
  '\n\nJavobni FAQAT JSON obyekt sifatida qaytar: {"summary": string, "deliverables": string[], "assumptions": string[], "missing_data": string[], "next_agent": string}.';

function httpError(status: number, signal: AbortSignal): ProviderError {
  if (status === 401 || status === 403) return new ProviderError("CONFIG", `Provider rad etdi (HTTP ${status}) — kalit/ruxsatni tekshiring`);
  if (status === 400 || status === 404 || status === 422) return new ProviderError("VALIDATION", `So'rov noto'g'ri (HTTP ${status})`);
  if (signal.aborted) return new ProviderError("TIMEOUT", "AI chaqiruvi to'xtatildi (timeout)");
  return new ProviderError("TRANSIENT", `Provider vaqtincha xato: HTTP ${status}`);
}
function parseOutput(text: string): Record<string, unknown> {
  const t = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/```$/, "");
  let o: unknown;
  try { o = JSON.parse(t); } catch { throw new ProviderError("TRANSIENT", "Model JSON qaytarmadi"); }
  if (!o || typeof o !== "object" || Array.isArray(o)) throw new ProviderError("TRANSIENT", "Model JSON obyekt qaytarmadi");
  return o as Record<string, unknown>;
}
function envPrice(env: Env): [number, number] {
  const a = Number(env.AI_LLM_PRICE_IN), b = Number(env.AI_LLM_PRICE_OUT);
  return a > 0 && b > 0 ? [a, b] : FALLBACK_PRICE;
}

export async function openAiCompatibleComplete(
  req: CompletionRequest, model: string, provider: "openai" | "openrouter", env: Env = process.env, f: Fetch = fetch,
): Promise<CompletionResult> {
  const base = provider === "openrouter" ? "https://openrouter.ai/api/v1" : "https://api.openai.com/v1";
  const key = env[KEY_VAR[provider]];
  if (!key) throw new ProviderError("CONFIG", `${KEY_VAR[provider]} o'rnatilmagan`);
  let res: Response;
  try {
    res = await f(`${base}/chat/completions`, {
      method: "POST",
      signal: req.signal,
      headers: { "content-type": "application/json", authorization: `Bearer ${key}`, ...(provider === "openrouter" ? { "x-title": "Ibrat Business OS" } : {}) },
      body: JSON.stringify({
        model,
        messages: [{ role: "system", content: req.system + JSON_INSTRUCTION }, { role: "user", content: req.user }],
        response_format: { type: "json_object" },
        ...(provider === "openrouter" ? { usage: { include: true } } : {}),
      }),
    });
  } catch {
    if (req.signal.aborted) throw new ProviderError("TIMEOUT", "AI chaqiruvi to'xtatildi (timeout)");
    throw new ProviderError("TRANSIENT", "Provider bilan aloqa yo'q");
  }
  if (!res.ok) throw httpError(res.status, req.signal);
  const j = (await res.json()) as {
    model?: string;
    choices?: { message?: { content?: string; refusal?: string | null }; finish_reason?: string }[];
    usage?: { prompt_tokens?: number; completion_tokens?: number; cost?: number };
  };
  const c = j.choices?.[0];
  if (c?.message?.refusal) throw new ProviderError("VALIDATION", "Model so'rovni rad etdi (refusal)");
  if (c?.finish_reason === "length") throw new ProviderError("TRANSIENT", "Javob uzilib qoldi (length)");
  const output = parseOutput(c?.message?.content ?? "");
  const [pin, pout] = envPrice(env);
  const usd = typeof j.usage?.cost === "number"
    ? j.usage.cost
    : ((j.usage?.prompt_tokens ?? 0) * pin + (j.usage?.completion_tokens ?? 0) * pout) / 1_000_000;
  const m = j.model ?? model;
  return { output: { ...output, _model: m }, usd, model: m, provider, synthetic: false };
}

export async function geminiComplete(req: CompletionRequest, model: string, env: Env = process.env, f: Fetch = fetch): Promise<CompletionResult> {
  const key = env.GEMINI_API_KEY;
  if (!key) throw new ProviderError("CONFIG", "GEMINI_API_KEY o'rnatilmagan");
  let res: Response;
  try {
    res = await f(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: "POST",
      signal: req.signal,
      headers: { "content-type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: req.system + JSON_INSTRUCTION }] },
        contents: [{ role: "user", parts: [{ text: req.user }] }],
        generationConfig: { responseMimeType: "application/json" },
      }),
    });
  } catch {
    if (req.signal.aborted) throw new ProviderError("TIMEOUT", "AI chaqiruvi to'xtatildi (timeout)");
    throw new ProviderError("TRANSIENT", "Provider bilan aloqa yo'q");
  }
  if (!res.ok) throw httpError(res.status, req.signal);
  const j = (await res.json()) as {
    candidates?: { content?: { parts?: { text?: string }[] }; finishReason?: string }[];
    promptFeedback?: { blockReason?: string };
    usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
    modelVersion?: string;
  };
  if (j.promptFeedback?.blockReason) throw new ProviderError("VALIDATION", `Model so'rovni rad etdi (${j.promptFeedback.blockReason})`);
  const cand = j.candidates?.[0];
  if (cand?.finishReason === "SAFETY") throw new ProviderError("VALIDATION", "Model so'rovni rad etdi (SAFETY)");
  if (cand?.finishReason === "MAX_TOKENS") throw new ProviderError("TRANSIENT", "Javob uzilib qoldi (MAX_TOKENS)");
  const output = parseOutput((cand?.content?.parts ?? []).map((p) => p.text ?? "").join(""));
  const [pin, pout] = envPrice(env);
  const usd = ((j.usageMetadata?.promptTokenCount ?? 0) * pin + (j.usageMetadata?.candidatesTokenCount ?? 0) * pout) / 1_000_000;
  const m = j.modelVersion ?? model;
  return { output: { ...output, _model: m }, usd, model: m, provider: "gemini", synthetic: false };
}

export async function complete(provider: ProviderId, model: string | null, req: CompletionRequest): Promise<CompletionResult> {
  if (provider === "mock") return withTimeout((signal) => mockComplete({ ...req, signal }), req.timeoutMs, req.signal);
  if (provider === "anthropic") return withTimeout((signal) => anthropicComplete({ ...req, signal }, model || DEFAULT_MODEL.anthropic), req.timeoutMs, req.signal);
  if (!model) throw new ProviderError("CONFIG", "AI_LLM_MODEL o'rnatilmagan");
  if (provider === "openai" || provider === "openrouter") return withTimeout((signal) => openAiCompatibleComplete({ ...req, signal }, model, provider), req.timeoutMs, req.signal);
  if (provider === "gemini") return withTimeout((signal) => geminiComplete({ ...req, signal }, model), req.timeoutMs, req.signal);
  throw new ProviderError("CONFIG", `Noma'lum provider: ${provider}`);
}
