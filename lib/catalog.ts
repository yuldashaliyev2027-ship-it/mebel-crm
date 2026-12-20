// Katalog va ombor: umumiy ro'yxatlar, CSV (server va client)

export type StockMode = "made_to_order" | "stock";
export type StockMoveKind = "in" | "out" | "reserve" | "unreserve" | "transfer_out" | "transfer_in" | "adjust";

export const STOCK_MODE_LABEL: Record<StockMode, string> = {
  made_to_order: "Buyurtma asosida (zavod tayyorlaydi)",
  stock: "Omborda tayyor turadi",
};

export const MOVE_LABEL: Record<StockMoveKind, string> = {
  in: "Kirim",
  out: "Chiqim",
  reserve: "Rezerv",
  unreserve: "Rezerv bekor",
  transfer_out: "Ko'chirildi (chiqdi)",
  transfer_in: "Ko'chirildi (keldi)",
  adjust: "Inventarizatsiya",
};

/** Ombor formasida tanlanadigan amallar (ko'chirish alohida forma) */
export const MOVE_ACTIONS: { key: Exclude<StockMoveKind, "transfer_out" | "transfer_in">; label: string; hint: string }[] = [
  { key: "in", label: "Kirim", hint: "Zavoddan yoki yetkazib beruvchidan keldi" },
  { key: "out", label: "Chiqim", hint: "Sotildi, mijozga ketdi, brak" },
  { key: "reserve", label: "Rezerv", hint: "Mijoz uchun band qilish" },
  { key: "unreserve", label: "Rezervni bekor qilish", hint: "Band qilingan mahsulotni bo'shatish" },
  { key: "adjust", label: "Inventarizatsiya", hint: "Sanalgan haqiqiy sonni kiriting — farq avtomatik yoziladi" },
];

/** CSV ustunlari: eksport va import bir xil tartibda */
export const CSV_COLUMNS = [
  "sku",
  "name",
  "category",
  "brand",
  "barcode",
  "base_price",
  "cost_price",
  "material",
  "width_mm",
  "height_mm",
  "depth_mm",
  "colors",
  "warranty_months",
  "stock_mode",
  "min_stock",
  "is_active",
  "description",
] as const;
export type CsvColumn = (typeof CSV_COLUMNS)[number];

export function csvEscape(v: unknown): string {
  const s = v == null ? "" : Array.isArray(v) ? v.join("; ") : String(v);
  return /[",\n\r;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Oddiy CSV o'quvchi: qo'shtirnoq, vergul yoki nuqta-vergul ajratgich (Excel uz/ru lokali) */
export function parseCsv(text: string): string[][] {
  const clean = text.replace(/^\uFEFF/, "");
  const firstLine = clean.split(/\r?\n/, 1)[0] ?? "";
  const sep = (firstLine.match(/;/g)?.length ?? 0) > (firstLine.match(/,/g)?.length ?? 0) ? ";" : ",";
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let q = false;
  for (let i = 0; i < clean.length; i++) {
    const c = clean[i];
    if (q) {
      if (c === '"' && clean[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === sep) {
      row.push(cell);
      cell = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && clean[i + 1] === "\n") i++;
      row.push(cell);
      if (row.some((x) => x.trim() !== "")) rows.push(row);
      row = [];
      cell = "";
    } else cell += c;
  }
  row.push(cell);
  if (row.some((x) => x.trim() !== "")) rows.push(row);
  return rows;
}

export const intOrNull = (v: unknown): number | null => {
  const d = String(v ?? "").replace(/[^\d]/g, "");
  return d ? Number(d) : null;
};

export const splitColors = (v: unknown): string[] =>
  String(v ?? "")
    .split(/[;,]/)
    .map((x) => x.trim())
    .filter(Boolean)
    .slice(0, 20);
