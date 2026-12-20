"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireAnyPerm, requirePerm } from "@/lib/session";
import { can } from "@/lib/permissions";
import { parseSum } from "@/lib/leads";
import { CSV_COLUMNS, intOrNull, parseCsv, splitColors, type StockMoveKind } from "@/lib/catalog";

export type StockState = { error?: string; ok?: string };

const MOVE_OK: Partial<Record<StockMoveKind, string>> = {
  in: "Kirim yozildi",
  out: "Chiqim yozildi",
  reserve: "Rezerv qilindi",
  unreserve: "Rezerv bekor qilindi",
  adjust: "Inventarizatsiya yozildi",
};

function dbError(msg: string): string {
  // raise exception matnlari o'zbekcha — o'zini ko'rsatamiz
  return msg.replace(/^.*?ERROR:\s*/, "");
}

export async function stockMove(productId: string, _: StockState, formData: FormData): Promise<StockState> {
  await requireAnyPerm("factories.edit", "stock.edit");
  const kind = String(formData.get("kind") ?? "") as StockMoveKind;
  if (!MOVE_OK[kind]) return { error: "Amalni tanlang" };
  const warehouse = String(formData.get("warehouse_id") ?? "");
  if (!warehouse) return { error: "Omborni tanlang" };
  const qty = intOrNull(formData.get("qty"));
  if (qty === null || (kind !== "adjust" && qty <= 0)) return { error: "Sonini kiriting" };
  const cost = parseSum(String(formData.get("unit_cost") ?? ""));

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("stock_move", {
    p_product: productId,
    p_warehouse: warehouse,
    p_kind: kind,
    p_qty: qty,
    p_note: String(formData.get("note") ?? "").trim() || null,
    p_order: null,
    p_unit_cost: kind === "in" ? cost : null,
  });
  if (error) return { error: dbError(error.message) };
  revalidatePath(`/katalog/${productId}`);
  revalidatePath("/katalog/ombor");
  revalidatePath("/katalog");
  return { ok: kind === "adjust" && !data ? "Farq yo'q — qoldiq to'g'ri" : MOVE_OK[kind] };
}

export async function stockTransfer(productId: string, _: StockState, formData: FormData): Promise<StockState> {
  await requireAnyPerm("factories.edit", "stock.edit");
  const from = String(formData.get("from") ?? "");
  const to = String(formData.get("to") ?? "");
  const qty = intOrNull(formData.get("qty"));
  if (!from || !to) return { error: "Ikkala omborni tanlang" };
  if (!qty) return { error: "Sonini kiriting" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("stock_transfer", {
    p_product: productId,
    p_from: from,
    p_to: to,
    p_qty: qty,
    p_note: String(formData.get("note") ?? "").trim() || null,
  });
  if (error) return { error: dbError(error.message) };
  revalidatePath(`/katalog/${productId}`);
  revalidatePath("/katalog/ombor");
  return { ok: "Ko'chirildi" };
}

export async function saveWarehouse(warehouseId: string | null, _: StockState, formData: FormData): Promise<StockState> {
  const { company } = await requirePerm("factories.edit");
  const name = String(formData.get("name") ?? "").trim();
  if (name.length < 2) return { error: "Ombor nomini kiriting" };
  const row = {
    name,
    address: String(formData.get("address") ?? "").trim() || null,
    is_active: formData.has("is_active") ? formData.getAll("is_active").includes("on") : true,
  };
  const supabase = await createClient();
  const { error } = warehouseId
    ? await supabase.from("warehouses").update(row).eq("id", warehouseId)
    : await supabase.from("warehouses").insert({ ...row, company_id: company.id });
  if (error) return { error: error.message.includes("warehouses_company_id_name_key") ? "Bunday nomli ombor bor" : error.message };
  revalidatePath("/katalog/ombor");
  return { ok: warehouseId ? "Saqlandi" : "Ombor qo'shildi" };
}

/**
 * CSV import: SKU bo'yicha mavjud bo'lsa yangilaydi, bo'lmasa qo'shadi.
 * Bo'sh katak — o'zgartirmaydi (yangi qatorda — standart qiymat).
 * Har qator alohida: bitta xato qator qolganlarini to'xtatmaydi.
 */
export async function importProductsCsv(_: StockState, formData: FormData): Promise<StockState> {
  const { company, member } = await requirePerm("factories.edit");
  const canCost = can(member, "costs.view");
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "CSV faylni tanlang" };
  if (file.size > 2 * 1024 * 1024) return { error: "Fayl 2 MB dan katta" };

  const rows = parseCsv(await file.text());
  if (rows.length < 2) return { error: "Faylda sarlavha va kamida bitta qator bo'lsin" };
  const head = rows[0].map((h) => h.trim().toLowerCase());
  const idx = new Map<string, number>(CSV_COLUMNS.map((c) => [c, head.indexOf(c)]));
  if ((idx.get("name") ?? -1) < 0 && (idx.get("sku") ?? -1) < 0) {
    return { error: "Sarlavhada kamida 'sku' yoki 'name' ustuni bo'lsin (eksport faylini namuna qiling)" };
  }
  if (rows.length > 1001) return { error: "Bir martada 1000 qatordan ko'p emas" };

  const supabase = await createClient();
  const { data: existing } = await supabase.from("products").select("id, sku");
  const bySku = new Map((existing ?? []).filter((p) => p.sku).map((p) => [String(p.sku).toUpperCase(), p.id as string]));

  let added = 0;
  let updated = 0;
  const errors: string[] = [];

  for (let r = 1; r < rows.length; r++) {
    const get = (c: string) => {
      const i = idx.get(c) ?? -1;
      return i >= 0 ? (rows[r][i] ?? "").trim() : "";
    };
    const line = r + 1;
    const row: Record<string, unknown> = {};
    const setText = (c: string) => {
      const v = get(c);
      if (v) row[c] = v;
    };
    ["name", "category", "brand", "barcode", "material", "description"].forEach(setText);
    for (const c of ["width_mm", "height_mm", "depth_mm", "warranty_months", "min_stock"]) {
      const v = get(c);
      if (v) row[c] = intOrNull(v);
    }
    const price = get("base_price");
    if (price) row.base_price = parseSum(price) ?? 0;
    const colors = get("colors");
    if (colors) row.colors = splitColors(colors);
    const mode = get("stock_mode");
    if (mode) {
      if (mode !== "stock" && mode !== "made_to_order") {
        errors.push(`${line}-qator: stock_mode faqat stock yoki made_to_order`);
        continue;
      }
      row.stock_mode = mode;
    }
    const active = get("is_active").toLowerCase();
    if (active) row.is_active = !["0", "false", "yo'q", "yoq", "no", "нет"].includes(active);

    const sku = get("sku").toUpperCase();
    const id = sku ? bySku.get(sku) : undefined;
    let productId = id;
    if (id) {
      const { error } = await supabase.from("products").update(row).eq("id", id);
      if (error) {
        errors.push(`${line}-qator (${sku}): ${friendly(error.message)}`);
        continue;
      }
      updated++;
    } else {
      if (!row.name || String(row.name).length < 2) {
        errors.push(`${line}-qator: yangi mahsulotga nom kerak`);
        continue;
      }
      const { data, error } = await supabase
        .from("products")
        .insert({ category: "Boshqa", base_price: 0, ...row, sku: sku || null, company_id: company.id })
        .select("id, sku")
        .single();
      if (error) {
        errors.push(`${line}-qator: ${friendly(error.message)}`);
        continue;
      }
      productId = data.id as string;
      if (data.sku) bySku.set(String(data.sku).toUpperCase(), productId);
      added++;
    }

    const cost = get("cost_price");
    if (canCost && cost && productId) {
      const c = parseSum(cost);
      if (c !== null) {
        const { error } = await supabase.from("product_costs").upsert({ product_id: productId, company_id: company.id, cost_price: c });
        if (error) errors.push(`${line}-qator: zavod narxi saqlanmadi`);
      }
    }
  }

  revalidatePath("/katalog");
  const summary = `Qo'shildi: ${added}, yangilandi: ${updated}`;
  if (errors.length) {
    return { ok: summary, error: errors.slice(0, 10).join("\n") + (errors.length > 10 ? `\n... yana ${errors.length - 10} ta` : "") };
  }
  return { ok: summary };
}

function friendly(msg: string): string {
  if (msg.includes("products_company_sku_uidx")) return "bu SKU boshqa mahsulotda bor";
  if (msg.includes("products_company_barcode_uidx")) return "bu shtrix-kod boshqa mahsulotda bor";
  if (msg.includes("check constraint")) return "noto'g'ri qiymat (o'lcham/son musbat bo'lsin)";
  return msg;
}
