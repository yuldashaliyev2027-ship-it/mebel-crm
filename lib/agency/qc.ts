// CEO sifat nazorati — kontent turi (kontekst) va MANBALI faktlar asosida (QA audit P1-01).
//
// Avvalgi muammo: ichki tahlildagi "kassaga 800 000 so'm tushgan" ham reklama narxi deb
// rad etilardi va topshiriq 3 marta qayta urinib FAILED bo'lardi.
//
// Qoidalar:
//  - Kontent turi agent o'zi aytgani bo'yicha emas, topshiriq/agent turidan aniqlanadi (contentTypeFor).
//  - Ichki turlar (INTERNAL_ANALYTICS, FINANCIAL_REPORT, KPI_REPORT, INTERNAL_SUMMARY): summalar —
//    o'lchov, narx emas. Talab: manba, chekli sonlar; TEST KPI faqat TEST topshiriqda.
//  - Ommaviy turlar (PUBLIC_MARKETING_COPY, ADVERTISEMENT, PUBLIC_OFFER) va PRODUCT_PRICE: har bir narx,
//    chegirma va va'da manbali fakt bilan mos bo'lishi shart (katalog narxi yoki Boss tasdiqlagan fakt).
//  - Agent o'zini VERIFIED deb belgilay olmaydi va o'z "verified_facts"ini bera olmaydi — ular e'tiborsiz.
//  - Siyosat buzilishi deterministik: qayta urinish foydasiz → retryable=false (BLOCKED, qo'lda ko'rish).

import type { AgentCode } from "./agents.ts";

export const CONTENT_TYPES = [
  "INTERNAL_ANALYTICS", "FINANCIAL_REPORT", "KPI_REPORT", "INTERNAL_SUMMARY",
  "PRODUCT_PRICE", "PUBLIC_MARKETING_COPY", "ADVERTISEMENT", "PUBLIC_OFFER",
] as const;
export type ContentType = (typeof CONTENT_TYPES)[number];
const INTERNAL = new Set<ContentType>(["INTERNAL_ANALYTICS", "FINANCIAL_REPORT", "KPI_REPORT", "INTERNAL_SUMMARY"]);

export type VerifiedFact =
  | { kind: "price"; amount: number; source: string; label?: string }
  | { kind: "discount"; percent: number; source: string }
  | { kind: "claim"; text: string; source: string };

export type QcIssue = { code: string; message: string };
export type QcVerdict = { pass: boolean; retryable: boolean; contentType: ContentType; issues: QcIssue[] };

/** Kontent turi — server tomonida, agent kodi va topshiriq turidan */
export function contentTypeFor(agent: AgentCode, kind?: string): ContentType {
  if (agent === "ANALYST") return kind === "budget" ? "FINANCIAL_REPORT" : "INTERNAL_ANALYTICS";
  if (agent === "CEO") return "INTERNAL_SUMMARY";
  if (agent === "TARGET") return "ADVERTISEMENT";
  if (agent === "CONTENT") return "INTERNAL_SUMMARY"; // brif — ichki hujjat; ommaviy matn COPY/SMM da
  return "PUBLIC_MARKETING_COPY"; // COPY, SMM, SEO
}

const norm = (s: string) => s.toLowerCase().replace(/[‘’`]/g, "'");
const MONEY = /(\d{1,3}(?:[ \u00a0.,]\d{3})+|\d{4,})\s?(?:so'm|som|sum|uzs|сум)/gi;
const DISCOUNT = /(\d{1,2})\s?%\s?(?:gacha\s)?(?:chegirma|skidka|arzon|скидк)/gi;
const CLAIMS: [RegExp, string][] = [
  [/kafolat/i, "kafolat va'dasi"],
  [/bepul yetkaz/i, "bepul yetkazish va'dasi"],
  [/eng arzon|eng yaxshi|raqobatsiz|1-raqamli|№\s?1/i, "isbotsiz ustunlik da'vosi"],
];
const FORBIDDEN: [RegExp, string][] = [[/qimor|lotereya|tavakkal o'yin/i, "islomiy qadriyatlarga zid mexanika"]];

export function extractMoney(text: string): number[] {
  return [...norm(text).matchAll(MONEY)].map((m) => Number(m[1].replace(/[^\d]/g, "")));
}
export function extractDiscounts(text: string): number[] {
  return [...norm(text).matchAll(DISCOUNT)].map((m) => Number(m[1]));
}

/** Ommaviy matn: agent natijasining tashqariga chiqadigan qismi */
function publicText(o: Record<string, unknown>): string {
  const parts: unknown[] = [o.deliverables, o.copy, o.variants, o.text, o.headline, o.cta];
  const t = parts.filter((p) => p !== undefined).map((p) => (typeof p === "string" ? p : JSON.stringify(p))).join("\n");
  return t || String(o.summary ?? "");
}

export function validateOutput(opts: {
  agent: AgentCode;
  contentType: ContentType;
  output: unknown;
  facts?: VerifiedFact[];
  taskIsTest: boolean;
  /** Natija deterministik server kodidan (Analyst) — LLM emas */
  trustedProducer?: boolean;
}): QcVerdict {
  const { contentType: ct } = opts;
  const issues: QcIssue[] = [];
  let retryable = true;
  const push = (code: string, message: string, deterministic = true) => {
    issues.push({ code, message });
    if (deterministic) retryable = false;
  };

  if (!opts.output || typeof opts.output !== "object" || Array.isArray(opts.output) || !Object.keys(opts.output).length) {
    return { pass: false, retryable: true, contentType: ct, issues: [{ code: "EMPTY", message: "Natija bo'sh" }] };
  }
  const o = opts.output as Record<string, unknown>;
  if (typeof o.summary !== "string" || o.summary.trim().length < 10) push("NO_SUMMARY", "Qisqacha xulosa (summary) yo'q", false);

  // Agent o'zini tasdiqlay olmaydi
  if (!opts.trustedProducer && String(o.data_status ?? "").toUpperCase() === "VERIFIED") {
    push("SELF_VERIFIED", "Agent o'z natijasini VERIFIED deb belgilay olmaydi (faqat server manbasi)");
  }
  // TEST ma'lumot real topshiriqqa o'tmaydi
  if (o.is_test === true && !opts.taskIsTest) push("TEST_IN_REAL", "TEST KPI/ma'lumot real topshiriq natijasida");

  if (INTERNAL.has(ct)) {
    const bad = JSON.stringify(o, (_k, v) => (typeof v === "number" && !Number.isFinite(v) ? "__BAD__" : v)).includes("__BAD__");
    if (bad) push("NON_FINITE", "KPI ichida NaN/Infinity bor");
    if ((ct === "INTERNAL_ANALYTICS" || ct === "FINANCIAL_REPORT" || ct === "KPI_REPORT") &&
        (!Array.isArray(o.sources) || o.sources.length === 0)) {
      push("NO_SOURCE", "Ma'lumot manbasi ko'rsatilmagan");
    }
    for (const [re, label] of FORBIDDEN) if (re.test(JSON.stringify(o))) push("FORBIDDEN", label);
    return { pass: issues.length === 0, retryable: issues.length ? retryable : true, contentType: ct, issues };
  }

  // Ommaviy / narx turlari — faqat manbali faktlar (agentning o'z "verified_facts" i hisobga olinmaydi)
  const facts = (opts.facts ?? []).filter((f) => f.source && !/^agent:/i.test(f.source));
  const text = publicText(o);
  const prices = new Set(facts.filter((f) => f.kind === "price").map((f) => (f as { amount: number }).amount));
  for (const amount of extractMoney(text)) {
    if (!prices.has(amount)) push("UNVERIFIED_PRICE", `Tasdiqlanmagan narx: ${amount.toLocaleString("ru-RU")} so'm (katalog/Boss manbasi yo'q)`);
  }
  const discounts = new Set(facts.filter((f) => f.kind === "discount").map((f) => (f as { percent: number }).percent));
  for (const p of extractDiscounts(text)) {
    if (!discounts.has(p)) push("UNVERIFIED_DISCOUNT", `Tasdiqlanmagan chegirma: ${p}%`);
  }
  const claims = facts.filter((f) => f.kind === "claim").map((f) => norm((f as { text: string }).text)).join(" | ");
  for (const [re, label] of CLAIMS) {
    const m = norm(text).match(re);
    if (m && !claims.includes(m[0])) push("UNVERIFIED_CLAIM", `Tasdiqlanmagan ${label}: "${m[0]}"`);
  }
  for (const [re, label] of FORBIDDEN) if (re.test(text)) push("FORBIDDEN", label);
  if (ct === "PRODUCT_PRICE" && extractMoney(text).length === 0) push("NO_PRICE", "Narx topilmadi", false);
  return { pass: issues.length === 0, retryable: issues.length ? retryable : true, contentType: ct, issues };
}
