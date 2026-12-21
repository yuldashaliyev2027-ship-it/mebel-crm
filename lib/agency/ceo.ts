// CEO AI: Boss topshirig'ini rejalash (decompose → route) va sifat nazorati (QC).
// Deterministik — pullik model chaqirmaydi. LLM ulansa, faqat agentlarning o'z ishi uchun ishlatiladi.

import { AGENT_BY_CODE, type AgentCode } from "./agents.ts";

export type CommandKind = "task" | "content" | "copywriter" | "smm" | "seo" | "ads" | "analytics" | "budget";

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
// Sifat nazorati
// ---------------------------------------------------------------------
export type QcResult = { pass: boolean; issues: string[] };

const RISKY: [RegExp, string][] = [
  [/kafolat/i, "kafolat va'dasi"],
  [/\d+\s?%\s?(chegirma|skidka|arzon)/i, "chegirma foizi"],
  [/eng arzon|eng yaxshi|raqobatsiz|1-raqamli/i, "isbotsiz ustunlik da'vosi"],
  [/\d[\d\s]{2,}\s?(so['‘’]?m|sum|uzs)/i, "narx"],
  [/bepul yetkaz/i, "bepul yetkazish va'dasi"],
  [/qimor|lotereya|tavakkal o'yin/i, "islomiy qadriyatlarga zid mexanika"],
];

/**
 * QC qoidalari:
 *  - natija bo'sh bo'lmasin, summary bo'lsin;
 *  - tasdiqlanmagan narx/chegirma/kafolat bo'lmasin (input.approved_facts da bo'lsa — ruxsat);
 *  - Analyst: KPI qiymatlari raqam yoki null (NaN/Infinity yo'q), manba ko'rsatilgan.
 */
export function review(agent: AgentCode, output: unknown, approvedFacts: string[] = []): QcResult {
  const issues: string[] = [];
  if (!output || typeof output !== "object" || Object.keys(output as object).length === 0) {
    return { pass: false, issues: ["Natija bo'sh"] };
  }
  const o = output as Record<string, unknown>;
  if (typeof o.summary !== "string" || o.summary.trim().length < 10) issues.push("Qisqacha xulosa (summary) yo'q");

  if (agent === "ANALYST") {
    const bad = JSON.stringify(o, (_k, v) => (typeof v === "number" && !Number.isFinite(v) ? "__BAD__" : v)).includes("__BAD__");
    if (bad) issues.push("KPI ichida NaN/Infinity bor");
    if (!o.sources || !Array.isArray(o.sources) || o.sources.length === 0) issues.push("Ma'lumot manbasi ko'rsatilmagan");
  } else {
    const text = JSON.stringify(o.deliverables ?? o);
    const facts = approvedFacts.join(" ").toLowerCase();
    for (const [re, label] of RISKY) {
      const m = text.match(re);
      if (m && !facts.includes(m[0].toLowerCase())) issues.push(`Tasdiqlanmagan ${label}: "${m[0]}"`);
    }
  }
  return { pass: issues.length === 0, issues };
}
