// CEO AI: Boss topshirig'ini rejalash (decompose → route) va sifat nazorati (QC).
// Deterministik — pullik model chaqirmaydi. LLM ulansa, faqat agentlarning o'z ishi uchun ishlatiladi.

import { AGENT_BY_CODE, type AgentCode } from "./agents.ts";
import { contentTypeFor, extractDiscounts, extractMoney, validateOutput, type ContentType, type VerifiedFact } from "./qc.ts";

export type CommandKind = "task" | "content" | "copywriter" | "smm" | "seo" | "ads" | "analytics" | "budget" | "campaign";

export type PlannedStep = {
  step: number;
  agent: AgentCode;
  title: string;
  description: string;
  kpi: string;
  priority: "P0" | "P1" | "P2";
  approvalRequired: boolean;
  dependsOn: number[]; // oldingi qadam raqamlari
};

export type Plan = {
  goal: string;
  kind: CommandKind;
  steps: PlannedStep[];
};

const KEYWORDS: [CommandKind, RegExp][] = [
  ["campaign", /marketing kampaniya|kunlik (marketing )?kampaniya|to'liq kampaniya/i],
  ["ads", /reklama|target|meta ads|google ads|budjet|byudjet|kampaniya|lid narxi|cpl|roas/i],
  ["seo", /seo|google maps|xarita|qidiruv|search console|business profile|sayt/i],
  ["smm", /instagram|telegram kanal|tiktok|youtube|facebook|reels|stories|story|canva|smm/i],
  ["copywriter", /matn|copy|ssenariy|hook|cta|tavsif|skript/i],
  ["content", /kontent|post|reja|auditoriya|raqobatchi|voronka|g'oya|g‘oya/i],
  ["analytics", /kpi|hisobot|tahlil|statistika|sotuv|analitika|xarajat|foyda|daromad/i],
];

export function classify(text: string): CommandKind {
  for (const [kind, re] of KEYWORDS) if (re.test(text)) return kind;
  return "task";
}

function step(n: number, agent: AgentCode, title: string, description: string, kpi: string, dependsOn: number[] = [], priority: PlannedStep["priority"] = "P1"): PlannedStep {
  return { step: n, agent, title, description, kpi, priority, approvalRequired: AGENT_BY_CODE[agent].approvalByDefault, dependsOn };
}

export function plan(kindIn: CommandKind, textIn: string): Plan {
  const text = textIn.trim().replace(/\s+/g, " ").slice(0, 500);
  const kind = kindIn === "task" ? classify(text) : kindIn;
  const t = text || "Umumiy marketing holati";
  const steps: PlannedStep[] = [];
  switch (kind) {
    case "campaign":
      // To'liq kampaniya: 6 mutaxassis. Bog'liqlik DAG — bitta agent yiqilsa mustaqil tarmoqlar ishlayveradi.
      steps.push(
        step(1, "CONTENT", `Kampaniya strategiyasi: ${t}`, "Auditoriya, asosiy xabar, 7 kunlik kanal rejasi, o'lchov kartasi.", "Bitta auditoriya + o'lchanadigan CTA", [], "P0"),
        step(2, "COPY", `Kampaniya matnlari: ${t}`, "Strategiya asosida A/B matnlar, hook, CTA. Narx/chegirma — faqat tasdiqlangan.", "Kamida 2 variant", [1]),
        step(3, "SMM", `7 kunlik kontent kalendari: ${t}`, "Kunma-kun format, kadr rejasi, nashr vaqti taklifi (nashr — Boss tasdig'idan keyin).", "7 kun × 1 post", [2]),
        step(4, "SEO", `SEO va qidiruv: ${t}`, "Kalit so'zlar, Google Business Profile, sahifa sarlavhalari.", "Dalilli topilmalar ro'yxati", [1]),
        step(5, "TARGET", `Reklama rejasi (qoralama): ${t}`, "Auditoriya, A/B, to'xtatish mezoni. Budjet summasi — Boss belgilaydi. Akkauntda hech narsa yoqilmaydi.", "Bir o'zgaruvchili test rejasi", [2]),
        step(6, "ANALYST", `Bazaviy KPI: ${t}`, "Joriy oy lid, konversiya, kassa — o'lchov bazasi. Yo'q ma'lumot — MISSING.", "Tekshirilgan KPI bazasi", [], "P0"),
      );
      break;
    case "content":
      steps.push(
        step(1, "CONTENT", `Kontent brifi: ${t}`, "Auditoriya, asosiy xabar, kanal, CTA va o'lchov kartasi.", "Bitta auditoriya + bitta o'lchanadigan CTA"),
        step(2, "COPY", `Matn variantlari: ${t}`, "Brif asosida A/B matnlar, hook va CTA.", "Kamida 2 variant, uydirma da'vosiz", [1]),
        step(3, "SMM", `Kanal maketi: ${t}`, "Format, kadrlar rejasi, Canva brif, nashr vaqti taklifi.", "Nashrga tayyor qoralama (nashr — Boss tasdig'idan keyin)", [2]),
      );
      break;
    case "copywriter":
      steps.push(step(1, "COPY", `Matn: ${t}`, "A/B variantlar, hook, CTA.", "Kamida 2 variant"));
      break;
    case "smm":
      steps.push(
        step(1, "COPY", `SMM uchun matn: ${t}`, "Kanalga mos qisqa matn va CTA.", "2 variant"),
        step(2, "SMM", `SMM maket: ${t}`, "Format, kadr rejasi, Canva brif.", "Nashrga tayyor qoralama", [1]),
      );
      break;
    case "seo":
      steps.push(step(1, "SEO", `SEO: ${t}`, "Semantik yadro / Local SEO / GBP bo'yicha topilmalar va ustuvorlik.", "Dalilli topilmalar ro'yxati"));
      break;
    case "ads":
    case "budget":
      steps.push(
        step(1, "ANALYST", `Bazaviy ko'rsatkichlar: ${t}`, "Lid manbalari, konversiya, mavjud xarajat ma'lumotlari. Yo'q ma'lumot — MISSING.", "CPL/CAC bazasi yoki MISSING", [], "P0"),
        step(2, "TARGET", `Reklama rejasi (qoralama): ${t}`, "Auditoriya, A/B, kunlik budjet taklifi, to'xtatish mezoni. Akkauntda hech narsa yoqilmaydi.", "Bir o'zgaruvchili test rejasi", [1]),
      );
      break;
    case "analytics":
      steps.push(step(1, "ANALYST", `Tahlil: ${t}`, "CRM va KPI ma'lumotlarini o'qish, hisoblash, xatolarni aniqlash, hisobot.", "Tekshirilgan KPI jadvali", [], "P0"));
      break;
    default:
      steps.push(
        step(1, "ANALYST", `Joriy holat: ${t}`, "Topshiriq uchun mavjud ma'lumotlar va bo'shliqlar.", "Ma'lumot sifati hisoboti", [], "P0"),
        step(2, "CONTENT", `Taklif: ${t}`, "Ma'lumotlar asosida 2 ta variant va tavsiya.", "2 variant: natija, xarajat, risk", [1]),
      );
  }
  return { goal: t, kind, steps };
}

// ---------------------------------------------------------------------
// Sifat nazorati — qc.ts (kontekst + manbali faktlar). Bu yerda moslik uchun qisqa o'ram.
// ---------------------------------------------------------------------
export type QcResult = { pass: boolean; issues: string[]; retryable: boolean };

/** Boss matnidagi tasdiqlangan faktlar → manbali faktlar (source: boss) */
export function bossFacts(approved: string[] = []): VerifiedFact[] {
  return approved.flatMap((t) => [
    { kind: "claim" as const, text: t, source: "boss" },
    ...extractMoney(t).map((amount) => ({ kind: "price" as const, amount, source: "boss" })),
    ...extractDiscounts(t).map((percent) => ({ kind: "discount" as const, percent, source: "boss" })),
  ]);
}

export function review(
  agent: AgentCode,
  output: unknown,
  approvedFacts: string[] = [],
  ctx: { kind?: string; facts?: VerifiedFact[]; taskIsTest?: boolean; contentType?: ContentType } = {},
): QcResult {
  const v = validateOutput({
    agent,
    contentType: ctx.contentType ?? contentTypeFor(agent, ctx.kind),
    output,
    facts: [...bossFacts(approvedFacts), ...(ctx.facts ?? [])],
    taskIsTest: ctx.taskIsTest ?? false,
    trustedProducer: agent === "ANALYST" || agent === "CEO", // ikkalasi ham server kodi (LLM emas)
  });
  return { pass: v.pass, retryable: v.retryable, issues: v.issues.map((i) => i.message) };
}
