"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requirePerm } from "@/lib/session";
import { can } from "@/lib/permissions";
import { normalizePhone, parseSum } from "@/lib/leads";
import { intOrNull, splitColors } from "@/lib/catalog";

export type FormState = { error?: string; saved?: boolean };

export async function saveFactory(
  factoryId: string | null,
  _: FormState,
  formData: FormData,
): Promise<FormState> {
  const { company } = await requirePerm("factories.edit");
  const name = String(formData.get("name") ?? "").trim();
  const phoneRaw = String(formData.get("phone") ?? "").trim();
  const phone = phoneRaw ? normalizePhone(phoneRaw) : null;
  const avg = Number(formData.get("avg_days")) || null;
  const rating = Number(formData.get("rating")) || null;

  if (name.length < 2) return { error: "Zavod nomini kiriting" };
  if (phoneRaw && !phone) return { error: "Telefon noto'g'ri" };
  if (avg !== null && (avg < 1 || avg > 365)) return { error: "O'rtacha muddat 1–365 kun bo'lsin" };

  const row = {
    name,
    phone,
    contact_person: String(formData.get("contact_person") ?? "").trim() || null,
    city: String(formData.get("city") ?? "").trim() || null,
    avg_days: avg,
    rating: rating && rating >= 1 && rating <= 5 ? rating : null,
    notes: String(formData.get("notes") ?? "").trim() || null,
  };

  const supabase = await createClient();
  if (factoryId) {
    const { error } = await supabase.from("factories").update(row).eq("id", factoryId);
    if (error) return { error: error.message };
    revalidatePath(`/zavodlar/${factoryId}`);
    revalidatePath("/zavodlar");
    return { saved: true };
  }

  const { data, error } = await supabase
    .from("factories")
    .insert({ ...row, company_id: company.id })
    .select("id")
    .single();
  if (error) return { error: error.message };
  revalidatePath("/zavodlar");
  redirect(`/zavodlar/${data.id}`);
}

export async function saveProduct(
  productId: string | null,
  _: FormState,
  formData: FormData,
): Promise<FormState> {
  const { company, member } = await requirePerm("factories.edit");
  const name = String(formData.get("name") ?? "").trim();
  const category = String(formData.get("category") ?? "").trim() || "Boshqa";
  const base = parseSum(String(formData.get("base_price") ?? "")) ?? 0;
  const costRaw = String(formData.get("cost_price") ?? "");
  const cost = parseSum(costRaw);

  if (name.length < 2) return { error: "Mahsulot nomini kiriting" };

  const text = (k: string) => (formData.has(k) ? String(formData.get(k) ?? "").trim() || null : undefined);
  const int = (k: string) => (formData.has(k) ? intOrNull(formData.get(k)) : undefined);
  const video = text("video_url");
  if (video && !/^https?:\/\//.test(video)) return { error: "Video havolasi https:// bilan boshlansin" };
  const mode = text("stock_mode");

  const row = {
    name,
    category,
    base_price: base,
    factory_id: String(formData.get("factory_id") ?? "") || null,
    // Tahrirlash formasida yashirin "off" + belgilangan "on" keladi; qo'shish formasida maydon yo'q → faol
    is_active: formData.getAll("is_active").length === 0 || formData.getAll("is_active").includes("on"),
    // Kengaytirilgan maydonlar faqat formada bo'lsa yoziladi (undefined — o'zgarmaydi)
    sku: text("sku"),
    barcode: text("barcode"),
    brand: text("brand"),
    description: text("description"),
    material: text("material"),
    video_url: video,
    width_mm: int("width_mm"),
    height_mm: int("height_mm"),
    depth_mm: int("depth_mm"),
    warranty_months: int("warranty_months"),
    min_stock: formData.has("min_stock") ? (intOrNull(formData.get("min_stock")) ?? 0) : undefined,
    stock_mode: mode === "stock" || mode === "made_to_order" ? mode : undefined,
    colors: formData.has("colors") ? splitColors(formData.get("colors")) : undefined,
    photos: formData.has("photos") ? formData.getAll("photos").map(String).filter((p) => p.startsWith(`${company.id}/products/`)) : undefined,
  };

  const supabase = await createClient();
  let id = productId;
  if (id) {
    const { error } = await supabase.from("products").update(row).eq("id", id);
    if (error) return { error: friendly(error.message) };
  } else {
    const { data, error } = await supabase
      .from("products")
      .insert({ ...row, company_id: company.id })
      .select("id")
      .single();
    if (error) return { error: friendly(error.message) };
    id = data.id as string;
  }

  if (can(member, "costs.view")) {
    if (cost !== null) {
      const { error } = await supabase
        .from("product_costs")
        .upsert({ product_id: id, company_id: company.id, cost_price: cost });
      if (error) return { error: `Mahsulot saqlandi, lekin zavod narxi saqlanmadi: ${error.message}` };
    } else if (!costRaw.trim()) {
      await supabase.from("product_costs").delete().eq("product_id", id);
    }
  }

  revalidatePath("/katalog");
  if (!productId) redirect("/katalog");
  return { saved: true };
}

/** Portal havolasini yangilash: eski havola darhol ishlamay qoladi */
export async function regeneratePortalToken(factoryId: string): Promise<{ error?: string }> {
  await requirePerm("factories.edit");
  const { randomBytes } = await import("node:crypto");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("factories")
    .update({ portal_token: randomBytes(18).toString("hex") })
    .eq("id", factoryId)
    .select("id");
  if (error) return { error: error.message };
  if (!data?.length) return { error: "Ruxsat yo'q" };
  revalidatePath(`/zavodlar/${factoryId}`);
  return {};
}

/** Portal havolasini darhol yopish (token o'zgarmaydi, muddati o'tgan bo'ladi) */
export async function revokePortal(factoryId: string): Promise<{ error?: string }> {
  await requirePerm("factories.edit");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("factories")
    .update({ portal_expires_at: new Date().toISOString() })
    .eq("id", factoryId)
    .select("id");
  if (error) return { error: error.message };
  if (!data?.length) return { error: "Ruxsat yo'q" };
  revalidatePath(`/zavodlar/${factoryId}`);
  return {};
}

function friendly(msg: string): string {
  if (msg.includes("products_company_sku_uidx")) return "Bu SKU boshqa mahsulotda bor";
  if (msg.includes("products_company_barcode_uidx")) return "Bu shtrix-kod boshqa mahsulotda bor";
  return msg;
}
