import "server-only";
import { deploymentGuard } from "../deploy-guard.ts";
import { realProviderStatus, type ProviderStatus } from "./providers.ts";

// Pullik AI — STANDART HOLATDA O'CHIQ. Adapter va qoidalar: providers.ts.
// Yoqish (Boss tasdig'i bilan, Vercel env): AI_PROVIDER=openrouter|openai|anthropic|gemini, mos kalit (OPENROUTER_API_KEY / OPENAI_API_KEY / ANTHROPIC_API_KEY / GEMINI_API_KEY), AI_LLM_MODEL, AI_LLM_ENABLED=true, AI_LLM_MONTHLY_USD=5 (taklif).

export function llmStatus(): ProviderStatus & { enabled: boolean; hasKey: boolean; ready: boolean } {
  const st = realProviderStatus(process.env, deploymentGuard(process.env).externalActionsAllowed);
  return {
    ...st,
    enabled: process.env.AI_LLM_ENABLED === "true",
    hasKey: st.state !== "PROVIDER_NOT_CONFIGURED" && st.state !== "API_KEY_REQUIRED",
    ready: st.state === "READY",
  };
}
