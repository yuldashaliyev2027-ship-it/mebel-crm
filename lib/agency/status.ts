// Agent kartasining HAQIQIY holati (QA P2-01). Sof funksiya — test qilinadi.
// Hech qachon "tayyor" deb ko'rsatilmaydi, agar haqiqatda ishlay olmasa.

import type { AgentConfig } from "./agents.ts";
import type { ProviderState } from "./providers.ts";

export const AGENT_STATES = [
  "NOT_CONFIGURED", "CONFIGURED", "MOCK_ONLY", "READY_FOR_TEST", "READY", "RUNNING", "BLOCKED", "FAILED", "DISABLED",
] as const;
export type AgentState = (typeof AGENT_STATES)[number];

export type RuntimeRow = {
  agent_code: string; is_test: boolean; pending: number; in_progress: number; done: number; blocked: number; failed: number;
  last_run_at: string | null; last_success_at: string | null; last_error_at: string | null; last_error: string | null;
  usd_paid: number; usd_synthetic: number;
};

export type AgentView = {
  state: AgentState;
  reason: string;
  mode: "REAL" | "TEST_ONLY" | "NONE";
  provider: string;
  real: RuntimeRow | null;
  test: RuntimeRow | null;
  lastRunAt: string | null;
  lastSuccessAt: string | null;
  lastErrorAt: string | null;
  lastError: string | null;
  costUsd: number;
};

const t = (s: string | null | undefined) => (s ? Date.parse(s) : 0);

export function agentView(opts: {
  agent: AgentConfig;
  registered: boolean;
  dbStatus?: string | null; // ai_agents.status: draft/pilot/active/disabled
  paused: boolean;
  providerState: ProviderState;
  rows: RuntimeRow[];
}): AgentView {
  const real = opts.rows.find((r) => r.agent_code === opts.agent.code && !r.is_test) ?? null;
  const test = opts.rows.find((r) => r.agent_code === opts.agent.code && r.is_test) ?? null;
  const both = [real, test].filter(Boolean) as RuntimeRow[];
  const max = (k: keyof RuntimeRow) => both.map((r) => r[k] as string | null).sort((a, b) => t(b) - t(a))[0] ?? null;
  const deterministic = opts.agent.executor === "deterministic";
  const provider = deterministic ? "server (LLMsiz)" : opts.providerState === "READY" ? "AI provider" : opts.providerState;
  const base = {
    provider, real, test,
    lastRunAt: max("last_run_at"), lastSuccessAt: max("last_success_at"), lastErrorAt: max("last_error_at"),
    lastError: [real, test].filter(Boolean).sort((a, b) => t(b!.last_error_at) - t(a!.last_error_at))[0]?.last_error ?? null,
    costUsd: both.reduce((s, r) => s + Number(r.usd_paid || 0), 0),
  };
  const mode: AgentView["mode"] = deterministic || opts.providerState === "READY" ? "REAL" : "TEST_ONLY";
  const v = (state: AgentState, reason: string, m: AgentView["mode"] = mode): AgentView => ({ state, reason, mode: m, ...base });

  if (!opts.registered) return v("NOT_CONFIGURED", "Agent kompaniyaga ulanmagan (Boss: 'Agentlarni ulash')", "NONE");
  if (opts.dbStatus === "disabled") return v("DISABLED", "Agent o'chirilgan", "NONE");
  if (opts.paused) return v("DISABLED", "Favqulodda to'xtatish yoqilgan", "NONE");
  if (both.some((r) => r.in_progress > 0)) return v("RUNNING", "Topshiriq bajarilmoqda");
  // Oxirgi hodisa xato bo'lsa — FAILED/BLOCKED (real ish ustun)
  const r = real ?? test;
  if (r && t(r.last_error_at) > t(r.last_success_at)) {
    if (r.failed > 0) return v("FAILED", `Oxirgi xato: ${r.last_error ?? "—"}`);
    if (r.blocked > 0) return v("BLOCKED", `Bloklangan: ${r.last_error ?? "—"}`);
  }
  if (deterministic) return v("READY", "Server kodi bilan ishlaydi (pullik AI kerak emas)");
  if (opts.providerState === "READY") return v("READY", "AI provider tayyor, budjet tasdiqlangan");
  if ((test?.done ?? 0) > 0) return v("READY_FOR_TEST", `Mock (sintetik) sinovdan o'tgan; real ish uchun: ${opts.providerState}`, "TEST_ONLY");
  if (opts.providerState === "BILLING_APPROVAL_REQUIRED") return v("CONFIGURED", "Kalit bor, Boss budjet tasdig'i kerak", "TEST_ONLY");
  return v("MOCK_ONLY", `Faqat TEST (mock) rejim; real ish uchun: ${opts.providerState}`, "TEST_ONLY");
}
