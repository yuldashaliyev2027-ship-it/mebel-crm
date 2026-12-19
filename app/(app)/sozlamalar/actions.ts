"use server";

import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { normalizePhone } from "@/lib/leads";
import { parseList, type CompanySettings } from "@/lib/settings";

export type SettingsState = { error?: string; ok?: string };

async function ownerCtx() {
  const s = await getSession();
  if (s.member.role !== "owner") throw new Error("Faqat kompaniya egasi o'zgartira oladi");
  return { ...s, supabase: await createClient() };
}

export async function saveCompany(_: SettingsState, fd: FormData): Promise<SettingsState> {
  try {
    const { company, supabase } = await ownerCtx();
    const name = String(fd.get("name") ?? "").trim();
    const phoneRaw = String(fd.get("phone") ?? "").trim();
    const phone = phoneRaw ? normalizePhone(phoneRaw) : null;
    if (name.length < 2 || name.length > 120) return { error: "Kompaniya nomi 2–120 belgi bo'lsin" };
    if (phoneRaw && !phone) return { error: "Telefon noto'g'ri. Masalan: 90 123 45 67" };
    const { error } = await supabase
      .from("companies")
      .update({ name, phone, address: String(fd.get("address") ?? "").trim().slice(0, 300) || null })
      .eq("id", company.id);
    if (error) return { error: error.message };
    revalidatePath("/", "layout");
    return { ok: "Saqlandi" };
  } catch (e) {
    return { error: (e as Error).message };
  }
}

export async function saveSales(_: SettingsState, fd: FormData): Promise<SettingsState> {
  try {
    const { company, supabase } = await ownerCtx();
    const prefix = String(fd.get("order_prefix") ?? "").trim().toUpperCase();
    if (!/^[A-Z0-9]{1,6}$/.test(prefix)) return { error: "Prefiks: 1–6 ta lotin harfi yoki raqam (masalan IBR)" };
    const raw = String(fd.get("monthly_target") ?? "").replace(/\D/g, "");
    const target = raw ? Math.min(Number(raw), 1e15) : null;
    const { error } = await supabase
      .from("companies")
      .update({ order_prefix: prefix, monthly_target: target || null })
      .eq("id", company.id);
    if (error) return { error: error.message };
    revalidatePath("/sozlamalar");
    revalidatePath("/dashboard");
    return { ok: "Saqlandi" };
  } catch (e) {
    return { error: (e as Error).message };
  }
}

export async function saveLists(_: SettingsState, fd: FormData): Promise<SettingsState> {
  try {
    const { company, supabase } = await ownerCtx();
    const { data } = await supabase.from("companies").select("settings").eq("id", company.id).single();
    const cur = (data?.settings ?? {}) as CompanySettings;
    const categories = parseList(String(fd.get("product_categories") ?? ""));
    const reasons = parseList(String(fd.get("lost_reasons") ?? ""));
    if (!categories.length) return { error: "Kamida bitta kategoriya kiriting" };
    if (!reasons.length) return { error: "Kamida bitta sabab kiriting" };
    const { error } = await supabase
      .from("companies")
      .update({ settings: { ...cur, product_categories: categories, lost_reasons: reasons } })
      .eq("id", company.id);
    if (error) return { error: error.message };
    revalidatePath("/sozlamalar");
    revalidatePath("/katalog");
    revalidatePath("/lidlar");
    return { ok: "Saqlandi" };
  } catch (e) {
    return { error: (e as Error).message };
  }
}
