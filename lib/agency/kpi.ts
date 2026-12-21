// IBRAT-ANALYST-007 — KPI dvigateli (sof funksiyalar, tashqi bog'liqliksiz).
// Qoidalar (07_Marketing Analyst AI yo'riqnomasi, 05/08/15-bandlar):
//   * Mavjud bo'lmagan raqam o'ylab topilmaydi; nol va "yo'q" bir xil emas.
//   * Nolga bo'lish → N/A (null), xato emas.
//   * Manbasi ko'rsatilmagan qator hisoblanmaydi (MISSING_SOURCE).
//   * Daromad foyda deb ko'rsatilmaydi.
// Formulalar IBRAT MARKETING OS → KPI / QA_KPI_TEST_ONLY varag'idagi formulalar bilan bir xil.

export type Num = number | null;

export type ParsedCell =
  | { kind: "value"; value: number }
  | { kind: "missing" }
  | { kind: "invalid"; raw: string };

/** "120 000" → 120000, "25,0%" → 0.25, "5,00×" → 5, "" → missing, "12a" → invalid */
export function parseCell(raw: unknown): ParsedCell {
  if (raw === null || raw === undefined) return { kind: "missing" };
  if (typeof raw === "number") return Number.isFinite(raw) ? { kind: "value", value: raw } : { kind: "invalid", raw: String(raw) };
  const s = String(raw).trim();
  if (s === "") return { kind: "missing" };
  let t = s.replace(/[\s\u00a0\u202f]/g, "").replace(/so['‘’`]?m$/i, "");
  let scale = 1;
  if (t.endsWith("%")) {
    scale = 0.01;
    t = t.slice(0, -1);
  } else if (t.endsWith("×") || t.toLowerCase().endsWith("x")) {
    t = t.slice(0, -1);
  }
  t = t.replace("−", "-").replace(",", ".");
  if (!/^-?\d+(\.\d+)?$/.test(t)) return { kind: "invalid", raw: s };
  return { kind: "value", value: Number(t) * scale };
}

export function div(a: Num, b: Num): Num {
  if (a === null || b === null || b === 0) return null;
  return a / b;
}

export const KPI_FIELDS = [
  "adSpend",          // Reklama sarfi
  "acquisitionCost",  // Jalb qilish xarajati
  "qualifiedLeads",   // Sifatli murojaatlar
  "orders",           // Tasdiqlangan buyurtmalar
  "newCustomers",     // Yangi mijozlar
  "adRevenue",        // Reklamaga bog'liq tushum
  "netRevenue",       // Sof tushum
  "totalCost",        // Jami xarajat
  "targetOrders",     // Maqsad: buyurtmalar
] as const;
export type KpiField = (typeof KPI_FIELDS)[number];

export type KpiInputRow = {
  rowNumber?: number;
  periodStart: string;
  periodEnd: string;
  channel: string;
  campaignId: string;
  source: string;
  values: Record<KpiField, unknown>;
};

export type KpiResult = {
  conversion: Num;   // buyurtma / sifatli murojaat
  cpl: Num;          // reklama sarfi / sifatli murojaat
  cpa: Num;          // reklama sarfi / buyurtma
  cac: Num;          // jalb qilish xarajati / yangi mijoz
  roas: Num;         // reklama tushumi / reklama sarfi
  roi: Num;          // (sof tushum − jami xarajat) / jami xarajat
  netProfit: Num;    // sof tushum − jami xarajat (soliqsiz — "hissa foydasi" ma'nosida)
  targetGap: Num;    // buyurtma − maqsad
  targetAchievement: Num; // buyurtma / maqsad
};

export type DataStatus = "VERIFIED" | "UNVERIFIED" | "MISSING" | "CONFLICT";

export type Issue = {
  row?: number;
  severity: "info" | "warning" | "error";
  code: "MISSING_SOURCE" | "MISSING_VALUE" | "INVALID_FORMAT" | "NEGATIVE_VALUE" | "DUPLICATE" | "LOGIC" | "TEST_DATA" | "DIV_ZERO";
  message: string;
};

export type RowOutput = {
  row?: number;
  channel: string;
  campaignId: string;
  status: DataStatus;
  inputs: Record<KpiField, Num>;
  kpi: KpiResult;
  issues: Issue[];
};

const LABELS: Record<KpiField, string> = {
  adSpend: "Reklama sarfi",
  acquisitionCost: "Jalb qilish xarajati",
  qualifiedLeads: "Sifatli murojaatlar",
  orders: "Tasdiqlangan buyurtmalar",
  newCustomers: "Yangi mijozlar",
  adRevenue: "Reklamaga bog'liq tushum",
  netRevenue: "Sof tushum",
  totalCost: "Jami xarajat",
  targetOrders: "Maqsad: buyurtmalar",
};

const EMPTY_KPI: KpiResult = {
  conversion: null, cpl: null, cpa: null, cac: null, roas: null, roi: null,
  netProfit: null, targetGap: null, targetAchievement: null,
};

export function computeKpi(v: Record<KpiField, Num>): KpiResult {
  const net = v.netRevenue !== null && v.totalCost !== null ? v.netRevenue - v.totalCost : null;
  return {
    conversion: div(v.orders, v.qualifiedLeads),
    cpl: div(v.adSpend, v.qualifiedLeads),
    cpa: div(v.adSpend, v.orders),
    cac: div(v.acquisitionCost, v.newCustomers),
    roas: div(v.adRevenue, v.adSpend),
    roi: div(net, v.totalCost),
    netProfit: net,
    targetGap: v.orders !== null && v.targetOrders !== null ? v.orders - v.targetOrders : null,
    targetAchievement: div(v.orders, v.targetOrders),
  };
}

export function analyzeRow(r: KpiInputRow): RowOutput {
  const issues: Issue[] = [];
  const inputs = {} as Record<KpiField, Num>;
  let invalid = false;
  for (const f of KPI_FIELDS) {
    const p = parseCell(r.values[f]);
    if (p.kind === "value") {
      if (p.value < 0) {
        issues.push({ row: r.rowNumber, severity: "error", code: "NEGATIVE_VALUE", message: `${LABELS[f]} manfiy: ${p.value}` });
        invalid = true;
        inputs[f] = null;
      } else inputs[f] = p.value;
    } else if (p.kind === "invalid") {
      issues.push({ row: r.rowNumber, severity: "error", code: "INVALID_FORMAT", message: `${LABELS[f]}: noto'g'ri format "${p.raw}"` });
      invalid = true;
      inputs[f] = null;
    } else {
      inputs[f] = null;
      issues.push({ row: r.rowNumber, severity: "warning", code: "MISSING_VALUE", message: `${LABELS[f]} kiritilmagan` });
    }
  }

  const source = (r.source ?? "").trim();
  if (!source) {
    issues.push({ row: r.rowNumber, severity: "error", code: "MISSING_SOURCE", message: "Tasdiqlangan manba ko'rsatilmagan — qator hisoblanmadi" });
    return { row: r.rowNumber, channel: r.channel, campaignId: r.campaignId, status: "MISSING", inputs, kpi: { ...EMPTY_KPI }, issues };
  }
  if (/sinov|test/i.test(source) || /^TEST-/i.test(r.campaignId)) {
    issues.push({ row: r.rowNumber, severity: "info", code: "TEST_DATA", message: "Sinov ma'lumoti — real hisobotga qo'shilmaydi" });
  }

  // Mantiqiy tekshiruvlar
  const v = inputs;
  if (v.orders !== null && v.qualifiedLeads !== null && v.orders > v.qualifiedLeads) {
    issues.push({ row: r.rowNumber, severity: "warning", code: "LOGIC", message: "Buyurtmalar sifatli murojaatlardan ko'p — atribusiyani tekshiring" });
  }
  if (v.newCustomers !== null && v.orders !== null && v.newCustomers > v.orders) {
    issues.push({ row: r.rowNumber, severity: "warning", code: "LOGIC", message: "Yangi mijozlar buyurtmalardan ko'p" });
  }
  if (v.adSpend !== null && v.acquisitionCost !== null && v.acquisitionCost < v.adSpend) {
    issues.push({ row: r.rowNumber, severity: "warning", code: "LOGIC", message: "Jalb qilish xarajati reklama sarfidan kam — CAC past ko'rinadi" });
  }
  if (v.adRevenue !== null && v.netRevenue !== null && v.adRevenue > v.netRevenue) {
    issues.push({ row: r.rowNumber, severity: "warning", code: "LOGIC", message: "Reklama tushumi umumiy sof tushumdan katta" });
  }

  const kpi = computeKpi(inputs);
  for (const [k, num, den] of [
    ["CPL", v.adSpend, v.qualifiedLeads],
    ["CPA", v.adSpend, v.orders],
    ["CAC", v.acquisitionCost, v.newCustomers],
    ["ROAS", v.adRevenue, v.adSpend],
    ["ROI", v.netRevenue, v.totalCost],
  ] as const) {
    if (num !== null && den === 0) {
      issues.push({ row: r.rowNumber, severity: "info", code: "DIV_ZERO", message: `${k}: maxraj nol — N/A` });
    }
  }
  const status: DataStatus = invalid ? "CONFLICT" : issues.some((i) => i.code === "MISSING_VALUE") ? "UNVERIFIED" : "VERIFIED";
  return { row: r.rowNumber, channel: r.channel, campaignId: r.campaignId, status, inputs, kpi, issues };
}

/** Takroriy yozuv: bir xil davr + kanal + kampaniya. */
export function findDuplicates(rows: KpiInputRow[]): Issue[] {
  const seen = new Map<string, number | undefined>();
  const out: Issue[] = [];
  for (const r of rows) {
    const key = [r.periodStart, r.periodEnd, r.channel.trim().toLowerCase(), r.campaignId.trim().toLowerCase()].join("|");
    if (seen.has(key)) {
      out.push({
        row: r.rowNumber,
        severity: "error",
        code: "DUPLICATE",
        message: `Takroriy yozuv (${seen.get(key) ?? "?"}-qator bilan bir xil davr/kanal/kampaniya) — hisobga ikki marta kiritilmadi`,
      });
    } else seen.set(key, r.rowNumber);
  }
  return out;
}

export type AnalystReport = {
  rows: RowOutput[];
  totals: { inputs: Record<KpiField, Num>; kpi: KpiResult; rowsCounted: number; complete: boolean };
  issues: Issue[];
  summary: string[];
  dataStatus: DataStatus;
};

/**
 * Jamlanma: faqat manbasi bor, takror bo'lmagan qatorlar qo'shiladi.
 * Bitta qatorda ham qiymat yo'q bo'lsa, jami "to'liq emas" deb belgilanadi va shu ko'rsatkich N/A.
 */
export function buildReport(rows: KpiInputRow[]): AnalystReport {
  const dupIssues = findDuplicates(rows);
  const dupRows = new Set(dupIssues.map((i) => i.row));
  const analyzed = rows.map(analyzeRow);
  const counted = analyzed.filter((r) => r.status !== "MISSING" && r.status !== "CONFLICT" && !dupRows.has(r.row));

  const totalsIn = {} as Record<KpiField, Num>;
  let complete = counted.length > 0;
  for (const f of KPI_FIELDS) {
    let sum: Num = counted.length ? 0 : null;
    for (const r of counted) {
      const x = r.inputs[f];
      if (x === null) {
        sum = null;
        complete = false;
        break;
      }
      sum = (sum as number) + x;
    }
    totalsIn[f] = sum;
  }
  const totalsKpi = computeKpi(totalsIn);
  const issues = [...dupIssues, ...analyzed.flatMap((r) => r.issues)];

  const summary: string[] = [];
  summary.push(`${rows.length} ta qator tekshirildi, ${counted.length} tasi hisobga olindi.`);
  const skipped = rows.length - counted.length;
  if (skipped) summary.push(`${skipped} ta qator chiqarildi (manba yo'q, xato format yoki takror).`);
  if (!complete) summary.push("Jamlanma to'liq emas: ayrim qiymatlar kiritilmagan — tegishli KPI N/A.");
  if (totalsKpi.roas !== null && totalsKpi.roi !== null && totalsKpi.roas >= 1 && totalsKpi.roi < 0) {
    summary.push("ROAS 1 dan yuqori, lekin ROI manfiy — tannarx va marjani tekshirish kerak.");
  }
  if (issues.some((i) => i.code === "TEST_DATA")) summary.push("Ma'lumotlar SINOV belgili — real biznes xulosasi chiqarilmaydi.");

  const errors = issues.filter((i) => i.severity === "error").length;
  const dataStatus: DataStatus = counted.length === 0 ? "MISSING" : errors ? "CONFLICT" : complete ? "VERIFIED" : "UNVERIFIED";
  return { rows: analyzed, totals: { inputs: totalsIn, kpi: totalsKpi, rowsCounted: counted.length, complete }, issues, summary, dataStatus };
}

// ---------------------------------------------------------------------
// Google Sheets KPI varag'i qatorini (A..N ustunlar) KpiInputRow'ga aylantirish
// A Davr boshi | B Davr oxiri | C Kanal | D Kampaniya ID | E Tasdiqlangan manba |
// F Reklama sarfi | G Jalb qilish xarajati | H Sifatli murojaatlar | I Buyurtmalar |
// J Yangi mijozlar | K Reklama tushumi | L Sof tushum | M Jami xarajat | N Maqsad
// ---------------------------------------------------------------------
export function rowFromSheet(cells: unknown[], rowNumber: number): KpiInputRow {
  const c = (i: number) => (cells[i] === undefined || cells[i] === null ? "" : String(cells[i]));
  return {
    rowNumber,
    periodStart: c(0),
    periodEnd: c(1),
    channel: c(2),
    campaignId: c(3),
    source: c(4),
    values: {
      adSpend: cells[5], acquisitionCost: cells[6], qualifiedLeads: cells[7], orders: cells[8],
      newCustomers: cells[9], adRevenue: cells[10], netRevenue: cells[11], totalCost: cells[12], targetOrders: cells[13],
    },
  };
}

export function fmtKpi(name: keyof KpiResult, v: Num): string {
  if (v === null) return "N/A";
  switch (name) {
    case "conversion":
    case "roi":
    case "targetAchievement":
      return (v * 100).toFixed(1).replace(".", ",") + "%";
    case "roas":
      return v.toFixed(2).replace(".", ",") + "×";
    default:
      return Math.round(v).toString().replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  }
}

// ---------------------------------------------------------------------
// Kassa (CRM `payments` jadvali) — CRM dashboard (0017) bilan bir xil qoida:
//   * mijozga qaytarish CRM'da direction='in', kind='refund' bo'lib yoziladi → MINUS;
//   * bekor qilingan (voided_at) to'lovlar hisobga kirmaydi;
//   * TEST buyurtmaga bog'langan to'lovlar chiqarib tashlanadi (CRM dashboardidan qat'iyroq).
// ---------------------------------------------------------------------
export type CashRow = { direction: string; kind: string; amount: number | string; voided_at?: string | null; order_is_test?: boolean | null };
export type CashTotals = { cashIn: number; refunds: number; cashOut: number; cashNet: number; testExcluded: number };

export function summarizeCash(rows: CashRow[]): CashTotals {
  let received = 0, refunds = 0, cashOut = 0, testExcluded = 0;
  for (const p of rows) {
    if (p.voided_at) continue;
    const amt = Number(p.amount);
    if (!Number.isFinite(amt)) continue;
    if (p.order_is_test) { testExcluded++; continue; }
    if (p.kind === "refund") refunds += amt;
    else if (p.direction === "in") received += amt;
    else if (p.direction === "out") cashOut += amt;
  }
  const cashIn = received - refunds; // sof tushum = CRM "Tushum"
  return { cashIn, refunds, cashOut, cashNet: cashIn - cashOut, testExcluded };
}
