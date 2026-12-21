// Topshiriq natijasi turlari (QA P2-02): UI tur bo'yicha xavfsiz ko'rsatadi, taxmin qilmaydi.

export type PromptPackage = { system: string; user: string; instruction_doc?: string };
export type Payload =
  | { kind: "prompt_package"; summary: string; pkg: PromptPackage; providerState?: string }
  | { kind: "report"; summary: string; data: Record<string, unknown>; synthetic: boolean }
  | { kind: "text"; text: string }
  | { kind: "blocked"; reason: string }
  | { kind: "error"; message: string }
  | { kind: "empty" }
  | { kind: "unknown"; raw: string };

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

export function isPromptPackage(v: unknown): v is PromptPackage {
  return isObj(v) && typeof v.system === "string" && typeof v.user === "string" &&
    (v.instruction_doc === undefined || typeof v.instruction_doc === "string");
}

export function classifyPayload(output: unknown, status?: string, errorLog?: string | null): Payload {
  if (output == null) {
    if (status === "BLOCKED") return { kind: "blocked", reason: errorLog ?? "Sabab ko'rsatilmagan" };
    if (status === "FAILED") return { kind: "error", message: errorLog ?? "Noma'lum xato" };
    return { kind: "empty" };
  }
  if (typeof output === "string") return { kind: "text", text: output };
  if (!isObj(output)) return { kind: "unknown", raw: JSON.stringify(output).slice(0, 2000) };
  if ("prompt_package" in output) {
    // Avval prompt paketi noto'g'ri tur deb tekshirilardi — endi aniq struktura talab qilinadi
    if (isPromptPackage(output.prompt_package)) {
      return { kind: "prompt_package", summary: String(output.summary ?? ""), pkg: output.prompt_package,
        providerState: typeof output.provider_state === "string" ? output.provider_state : undefined };
    }
    return { kind: "unknown", raw: JSON.stringify(output).slice(0, 2000) };
  }
  if (typeof output.summary === "string") {
    const { summary, ...data } = output;
    return { kind: "report", summary, data, synthetic: output.synthetic === true };
  }
  if (Object.keys(output).length === 0) return { kind: "empty" };
  return { kind: "unknown", raw: JSON.stringify(output).slice(0, 2000) };
}
