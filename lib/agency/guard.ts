// Ruxsat chegaralari — dastur darajasida. Bazadagi triggerlar ikkinchi qatlam.
// Analyst pilot: faqat "_TEST_ONLY" bilan tugaydigan varaqlarga yozishi mumkin.

export class GuardError extends Error {
  code: "WRITE_BLOCKED" | "EXTERNAL_BLOCKED" | "PAUSED" | "BUDGET";
  constructor(code: "WRITE_BLOCKED" | "EXTERNAL_BLOCKED" | "PAUSED" | "BUDGET", message: string) {
    super(message);
    this.code = code;
    this.name = "GuardError";
  }
}

/** Yozishga ruxsat etilgan varaq: nomi _TEST_ONLY bilan tugaydi. Asosiy AGENTS/TASKS/KPI — faqat o'qish. */
export function isWritableSheet(sheetName: string): boolean {
  return /_TEST_ONLY$/.test(sheetName.trim());
}

export function assertSheetWritable(range: string): void {
  // "QA_KPI_TEST_ONLY!A1:B2" yoki "'QA X_TEST_ONLY'!A1"
  const sheet = range.includes("!") ? range.slice(0, range.lastIndexOf("!")).replace(/^'|'$/g, "") : range;
  if (!isWritableSheet(sheet)) {
    throw new GuardError("WRITE_BLOCKED", `Yozish bloklandi: "${sheet}" asosiy biznes varag'i. Pilot faqat *_TEST_ONLY varaqlarga yozadi.`);
  }
}

/** Tashqi amal turlari — hech biri tasdiqsiz bajarilmaydi. Ijrochilar hozircha ulanmagan. */
export const EXTERNAL_KINDS = ["publish", "ad_launch", "spend", "send_customer", "paid_api", "price_change"] as const;
export type ExternalKind = (typeof EXTERNAL_KINDS)[number];

export function assertExternalAllowed(a: { status: string; expires_at: string; paused: boolean }, now = new Date()): void {
  if (a.paused) throw new GuardError("PAUSED", "Agentlik to'xtatilgan — tashqi amal bloklandi");
  if (a.status !== "APPROVED") throw new GuardError("EXTERNAL_BLOCKED", "Boss tasdig'isiz tashqi amal bajarilmaydi");
  if (new Date(a.expires_at).getTime() < now.getTime()) throw new GuardError("EXTERNAL_BLOCKED", "Tasdiq muddati o'tgan");
}

/** Pullik so'rov (LLM): yoqilgan, kalit bor, oylik limit oshmagan bo'lsa. */
export function assertPaidAllowed(opts: { enabled: boolean; hasKey: boolean; spentThisMonth: number; monthlyBudget: number; estimate: number }): void {
  if (!opts.enabled || !opts.hasKey) {
    throw new GuardError("BUDGET", "Pullik AI so'rovlari o'chiq (AI_LLM_ENABLED yoki API kalit yo'q) — Boss tasdig'i kerak");
  }
  if (opts.monthlyBudget <= 0 || opts.spentThisMonth + opts.estimate > opts.monthlyBudget) {
    throw new GuardError("BUDGET", "Oylik AI budjeti chegarasi — so'rov bloklandi");
  }
}
