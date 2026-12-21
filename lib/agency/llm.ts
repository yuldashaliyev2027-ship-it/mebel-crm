import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { assertPaidAllowed } from "./guard.ts";
import type { AgentConfig } from "./agents.ts";

// Pullik AI so'rovlari — STANDART HOLATDA O'CHIQ.
// Yoqish uchun Vercel'da (Boss tasdig'i bilan):
//   ANTHROPIC_API_KEY=...         (Claude Console → API Keys)
//   AI_LLM_ENABLED=true
//   AI_LLM_MONTHLY_USD=10         (oylik chegara, dollar; 0 = hech narsa yuborilmaydi)
// Model: claude-opus-5-5 ($4 / $20 per 1M token). AI_LLM_MODEL bilan o'zgartirish mumkin.

const MODEL = process.env.AI_LLM_MODEL || "claude-opus-5-5";
const PRICE: Record<string, [number, number]> = {
  "claude-opus-5-5": [4, 20],
  "claude-sonnet-5-5": [2, 10],
  "claude-haiku-5-5": [0.1, 0.5],
};

export function llmStatus() {
  const enabled = process.env.AI_LLM_ENABLED === "true";
  const hasKey = !!process.env.ANTHROPIC_API_KEY;
  const monthlyUsd = Number(process.env.AI_LLM_MONTHLY_USD || 0);
  return { enabled, hasKey, monthlyUsd, model: MODEL, ready: enabled && hasKey && monthlyUsd > 0 };
}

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

export type LlmResult = { output: Record<string, unknown>; usd: number; model: string };

/**
 * Agent ishini Claude orqali bajaradi. Chegaralar: yoqilgan + kalit + oylik limit.
 * Xato bo'lsa — HttpError/Error tashlanadi; qayta urinishni SDK (2 marta) va navbat bajaradi.
 */
export async function runAgentLlm(agent: AgentConfig, taskText: string, spentThisMonthUsd: number): Promise<LlmResult> {
  const st = llmStatus();
  const estimate = 0.15; // bitta so'rov uchun yuqori baho ($)
  assertPaidAllowed({ enabled: st.enabled, hasKey: st.hasKey, spentThisMonth: spentThisMonthUsd, monthlyBudget: st.monthlyUsd, estimate });

  const client = new Anthropic({ timeout: 90_000 });
  const res = await client.beta.messages.create({
    model: MODEL,
    max_tokens: 8000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    system: agent.runtimePrompt,
    output_config: { effort: "medium", format: { type: "json_schema", schema: OUTPUT_SCHEMA } },
    messages: [{ role: "user", content: taskText }],
  });

  if (res.stop_reason === "refusal") throw new Error("Model so'rovni rad etdi (refusal)");
  if (res.stop_reason === "max_tokens") throw new Error("Javob uzilib qoldi (max_tokens)");
  const text = res.content.map((b) => (b.type === "text" ? b.text : "")).join("");
  let output: Record<string, unknown>;
  try {
    output = JSON.parse(text) as Record<string, unknown>;
  } catch {
    throw new Error("Model JSON qaytarmadi");
  }
  const [pin, pout] = PRICE[res.model] ?? PRICE[MODEL] ?? [4, 20];
  const usd = (res.usage.input_tokens * pin + res.usage.output_tokens * pout) / 1_000_000;
  return { output: { ...output, _model: res.model, _usd: Number(usd.toFixed(4)) }, usd, model: res.model };
}
