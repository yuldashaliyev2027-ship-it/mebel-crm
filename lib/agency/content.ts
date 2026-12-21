// Kontent fabrikasi — bosqichlar, platformaga moslash, sifat nazorati, kalendar (sof funksiyalar).
//
// Qoidalar:
//  - Narx/chegirma/kafolat faqat MANBALI faktlardan (katalog yoki Boss kiritgan) — validateOutput (qc.ts).
//  - Shablon (rule-based) qoralama "AI natijasi" deb ko'rsatilmaydi: source = "template".
//  - Nashr qilish bu modulda YO'Q: READY = nashrga tayyor, tashqi amal alohida Boss tasdig'i bilan.

import { validateOutput, type QcIssue, type VerifiedFact } from "./qc.ts";

export const STAGES = [
  "PRODUCT", "AUDIENCE", "IDEA", "STRATEGY", "COPY", "SCRIPT", "DESIGN", "CALENDAR", "QC", "APPROVAL", "READY", "ANALYTICS",
] as const;
export type Stage = (typeof STAGES)[number];

export const STAGE_LABEL: Record<Stage, string> = {
  PRODUCT: "Mahsulot ma'lumotlari", AUDIENCE: "Auditoriya tahlili", IDEA: "Kontent g'oyasi", STRATEGY: "Strategiya",
  COPY: "Kopirayting", SCRIPT: "Video ssenariysi", DESIGN: "Dizayn brifi", CALENDAR: "Kontent kalendari",
  QC: "CEO sifat nazorati", APPROVAL: "Boss tasdig'i", READY: "Nashrga tayyor", ANALYTICS: "Analitika",
};
/** Har bosqichda to'ldiriladigan maydon (data[key]) va mas'ul agent */
export const STAGE_FIELD: Partial<Record<Stage, { key: string; agent: string; hint: string }>> = {
  PRODUCT: { key: "product", agent: "CONTENT", hint: "Faqat tasdiqlangan faktlar: nomi, material, o'lcham, narx (katalogdan)" },
  AUDIENCE: { key: "audience", agent: "CONTENT", hint: "Kim uchun, qanday muammo, qayerda (shahar/tuman)" },
  IDEA: { key: "idea", agent: "CONTENT", hint: "Bitta asosiy g'oya va xabar" },
  STRATEGY: { key: "strategy", agent: "CONTENT", hint: "Maqsad (lid/ishonch/qamrov), CTA, o'lchanadigan KPI" },
  COPY: { key: "copy", agent: "COPY", hint: "Post matni (platforma limiti ichida)" },
  SCRIPT: { key: "script", agent: "COPY", hint: "Video: 0–3 s hook, asosiy qism, CTA (video formatlar uchun majburiy)" },
  DESIGN: { key: "design", agent: "SMM", hint: "Format, o'lcham, rang, kadrlar ro'yxati" },
  CALENDAR: { key: "schedule", agent: "SMM", hint: "Sana va vaqt (kalendarga qo'yiladi)" },
};
export const nextStage = (s: Stage): Stage | null => STAGES[STAGES.indexOf(s) + 1] ?? null;

export const PLATFORMS = ["instagram", "telegram", "facebook", "tiktok", "youtube"] as const;
export type Platform = (typeof PLATFORMS)[number];
export const FORMATS = ["post", "reels", "stories", "video", "shorts", "carousel"] as const;
export type Format = (typeof FORMATS)[number];
const VIDEO: Format[] = ["reels", "stories", "video", "shorts"];

export const PLATFORM_RULES: Record<Platform, { label: string; maxText: number; maxHashtags: number; formats: Format[]; spec: string; bestTime: string }> = {
  instagram: { label: "Instagram", maxText: 2200, maxHashtags: 30, formats: ["post", "carousel", "reels", "stories"], spec: "1080×1350 post, 1080×1920 Reels/Stories, Reels ≤ 90 s", bestTime: "19:00–21:00" },
  telegram: { label: "Telegram", maxText: 4096, maxHashtags: 5, formats: ["post", "video"], spec: "Rasm bilan post: izoh ≤ 1024 belgi, matnli post ≤ 4096", bestTime: "09:00 / 20:00" },
  facebook: { label: "Facebook", maxText: 5000, maxHashtags: 5, formats: ["post", "carousel", "reels", "video"], spec: "1080×1080 yoki 1080×1350, Reels 9:16", bestTime: "12:00–14:00" },
  tiktok: { label: "TikTok", maxText: 2200, maxHashtags: 8, formats: ["video"], spec: "9:16, 1080×1920, 15–60 s, birinchi 2 s da hook", bestTime: "18:00–22:00" },
  youtube: { label: "YouTube", maxText: 5000, maxHashtags: 15, formats: ["shorts", "video"], spec: "Shorts 9:16 ≤ 60 s; sarlavha ≤ 100 belgi", bestTime: "17:00–20:00" },
};

export const hashtags = (t: string) => (t.match(/(^|\s)#[\p{L}\d_]+/gu) ?? []).length;

/** Platforma talablariga moslik (deterministik) */
export function platformIssues(p: Platform, format: Format, data: Record<string, unknown>, hasPhoto = true): QcIssue[] {
  const r = PLATFORM_RULES[p];
  const copy = String(data.copy ?? "");
  const out: QcIssue[] = [];
  if (!r.formats.includes(format)) out.push({ code: "FORMAT", message: `${r.label} uchun "${format}" formati mos emas (${r.formats.join(", ")})` });
  if (copy.length > r.maxText) out.push({ code: "TOO_LONG", message: `${r.label}: matn ${copy.length} belgi, limit ${r.maxText}` });
  if (p === "telegram" && hasPhoto && format === "post" && copy.length > 1024) out.push({ code: "TG_CAPTION", message: "Telegram: rasm izohi 1024 belgidan oshmasin (yoki matnli post qiling)" });
  if (hashtags(copy) > r.maxHashtags) out.push({ code: "HASHTAGS", message: `${r.label}: heshteglar ${hashtags(copy)} ta, tavsiya ≤ ${r.maxHashtags}` });
  if (VIDEO.includes(format) && String(data.script ?? "").trim().length < 20) out.push({ code: "NO_SCRIPT", message: "Video format uchun ssenariy majburiy" });
  if (p === "youtube" && String(data.title ?? "").length > 100) out.push({ code: "YT_TITLE", message: "YouTube sarlavhasi 100 belgidan oshmasin" });
  return out;
}

/** CEO sifat nazorati: majburiy maydonlar + platforma + narx/chegirma/da'volar manbasi */
export function qcContent(opts: { platform: Platform; format: Format; data: Record<string, unknown>; facts: VerifiedFact[]; isTest: boolean }): { pass: boolean; issues: QcIssue[] } {
  const { data } = opts;
  const issues: QcIssue[] = [];
  for (const s of ["PRODUCT", "AUDIENCE", "IDEA", "STRATEGY", "COPY", "DESIGN"] as Stage[]) {
    const f = STAGE_FIELD[s]!;
    if (String(data[f.key] ?? "").trim().length < 5) issues.push({ code: "MISSING", message: `${STAGE_LABEL[s]} to'ldirilmagan` });
  }
  issues.push(...platformIssues(opts.platform, opts.format, data));
  const v = validateOutput({
    agent: "COPY", contentType: "PUBLIC_MARKETING_COPY", taskIsTest: opts.isTest, facts: opts.facts,
    output: { summary: String(data.idea ?? data.copy ?? "kontent").padEnd(10, "."), text: [data.copy, data.script, data.design].filter(Boolean).join("\n") },
  });
  issues.push(...v.issues.filter((i) => i.code !== "NO_SUMMARY"));
  return { pass: issues.length === 0, issues };
}

/** Katalogdan tasdiqlangan faktlar (narx, kafolat) — manba bilan */
export function catalogFacts(p: { base_price?: number | null; warranty_months?: number | null; name?: string } | null | undefined): VerifiedFact[] {
  if (!p) return [];
  const f: VerifiedFact[] = [];
  if (p.base_price && p.base_price > 0) f.push({ kind: "price", amount: p.base_price, source: "catalog:products.base_price", label: p.name });
  if (p.warranty_months && p.warranty_months > 0) f.push({ kind: "claim", text: "kafolat", source: "catalog:products.warranty_months" });
  return f;
}

export type ProductCtx = { name: string; category?: string | null; material?: string | null; colors?: string[] | null;
  width_mm?: number | null; height_mm?: number | null; depth_mm?: number | null; base_price?: number | null; warranty_months?: number | null };

const som = (n: number) => n.toLocaleString("ru-RU").replace(/\u00a0/g, " ") + " so'm";

/** Shablon qoralama (AI emas): faqat mahsulot kartasidagi faktlardan. Boss/agent tahrirlaydi. */
export function templateDraft(stage: Stage, p: ProductCtx | null, platform: Platform, format: Format): string {
  const name = p?.name ?? "Mahsulot";
  const dims = p?.width_mm && p?.height_mm ? `${p.width_mm}×${p.height_mm}${p.depth_mm ? "×" + p.depth_mm : ""} mm` : null;
  switch (stage) {
    case "PRODUCT":
      return [`Nomi: ${name}`, p?.category && `Turkum: ${p.category}`, p?.material && `Material: ${p.material}`,
        p?.colors?.length && `Ranglar: ${p.colors.join(", ")}`, dims && `O'lcham: ${dims}`,
        p?.base_price ? `Narx (katalog): ${som(p.base_price)}` : "Narx: katalogda yo'q — matnda narx yozilmaydi",
        p?.warranty_months ? `Kafolat (katalog): ${p.warranty_months} oy` : null].filter(Boolean).join("\n");
    case "AUDIENCE": return `Kim: yangi uy olgan yoki ta'mir qilayotgan oilalar.\nMuammo: sifatli va o'lchamga mos ${name.toLowerCase()} topish.\nQayerda: do'kon joylashgan shahar (aniqlashtiring).`;
    case "IDEA": return `"${name}" — real xonada qanday ko'rinishini ko'rsatish (oldin/keyin yoki xona bo'ylab ko'rsatuv).`;
    case "STRATEGY": return `Maqsad: so'rov (lid) olish.\nCTA: "Narx va o'lcham uchun yozing".\nKPI: so'rovlar soni (CRM lidlar, manba: ${PLATFORM_RULES[platform].label}).`;
    case "COPY": return `${name}${p?.material ? " — " + p.material : ""}.\n${dims ? "O'lcham: " + dims + ".\n" : ""}${p?.base_price ? "Narx: " + som(p.base_price) + ".\n" : ""}Batafsil ma'lumot va o'lchov uchun bizga yozing.`;
    case "SCRIPT": return VIDEO.includes(format)
      ? `0–3 s: xonaning umumiy ko'rinishi, matn "${name}".\n3–15 s: material va detallar yaqindan.\n15–25 s: o'lcham va rang variantlari.\nOxiri: CTA — "Yozing — narx va o'lchamni aniqlaymiz".`
      : "Video format emas — ssenariy shart emas.";
    case "DESIGN": return `Format: ${format}, ${PLATFORM_RULES[platform].spec}.\nKadrlar: umumiy ko'rinish, detal, o'lcham.\nUslub: tabiiy yorug'lik, IBRAT logotipi pastki burchakda.`;
    case "CALENDAR": return `Tavsiya vaqt: ${PLATFORM_RULES[platform].bestTime}`;
    default: return "";
  }
}

/** N kunlik reja: sanalar (YYYY-MM-DD) va platformalar aylanma */
export function planDates(startIso: string, days: number, platforms: Platform[]): { date: string; platform: Platform }[] {
  const n = Math.max(1, Math.min(31, Math.floor(days)));
  const ps = platforms.length ? platforms : (["instagram"] as Platform[]);
  const [y, m, d] = startIso.split("-").map(Number);
  return Array.from({ length: n }, (_, i) => {
    const dt = new Date(Date.UTC(y, m - 1, d + i));
    return { date: dt.toISOString().slice(0, 10), platform: ps[i % ps.length] };
  });
}

export function defaultFormat(p: Platform): Format {
  return p === "tiktok" ? "video" : p === "youtube" ? "shorts" : p === "instagram" ? "reels" : "post";
}
