"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireAnyPerm, requirePerm } from "@/lib/session";
import { normalizePhone } from "@/lib/leads";

export type CustomerFormState = { error?: string; ok?: boolean };

/** Mijoz kartasi: ism, manzil, izoh (telefon — birlashtirish orqali) */
export async function updateCustomer(
  customerId: string,
  _: CustomerFormState,
  formData: FormData,
): Promise<CustomerFormState> {
  await requireAnyPerm("leads.edit", "orders.edit");
  const full_name = String(formData.get("full_name") ?? "").trim();
  if (full_name.length < 2) return { error: "Mijoz ismini kiriting" };
  const supabase = await createClient();
  const { error } = await supabase
    .from("customers")
    .update({
      full_name,
      address: String(formData.get("address") ?? "").trim() || null,
      notes: String(formData.get("notes") ?? "").trim() || null,
    })
    .eq("id", customerId);
  if (error) return { error: error.message };
  revalidatePath(`/mijozlar/${customerId}`);
  return { ok: true };
}

/** Boshqa raqamdagi dublikat kartani shu mijozga qo'shish */
export async function mergeCustomerByPhone(
  keepId: string,
  _: CustomerFormState,
  formData: FormData,
): Promise<CustomerFormState> {
  const { company } = await requirePerm("orders.view_all");
  const phone = normalizePhone(String(formData.get("phone") ?? ""));
  if (!phone) return { error: "Telefon raqami noto'g'ri. Masalan: 90 123 45 67" };
  if (formData.get("confirm") !== "on") return { error: "Birlashtirishni tasdiqlang" };

  const supabase = await createClient();
  const { data: other } = await supabase
    .from("customers")
    .select("id, is_test")
    .eq("company_id", company.id)
    .is("merged_into", null)
    .eq("phone_key", phone.slice(-9))
    .maybeSingle();
  if (!other) return { error: "Bu raqamli boshqa mijoz topilmadi" };
  if (other.id === keepId) return { error: "Bu shu mijozning o'z raqami" };

  const { data: keep } = await supabase.from("customers").select("is_test").eq("company_id", company.id)
    .eq("id", keepId).maybeSingle();
  if (!keep || keep.is_test !== other.is_test) return { error: "Mijozlar tekshirilmadi yoki TEST belgisi mos emas." };
  const { error } = await supabase.rpc("merge_customers", { p_keep: keepId, p_drop: other.id });
  if (error) return { error: error.message };
  revalidatePath(`/mijozlar/${keepId}`);
  revalidatePath("/mijozlar");
  return { ok: true };
}

/** Dublikat lidni shu lidga qo'shish */
export async function mergeLeads(keepId: string, dropId: string): Promise<{ error?: string }> {
  await requirePerm("leads.edit");
  const supabase = await createClient();
  const { data: leads } = await supabase.from("leads").select("id, is_test").in("id", [keepId, dropId]);
  if (leads?.length !== 2 || leads[0].is_test !== leads[1].is_test)
    return { error: "Lidlar tekshirilmadi yoki TEST belgisi mos emas." };
  const { error } = await supabase.rpc("merge_leads", { p_keep: keepId, p_drop: dropId });
  if (error) return { error: error.message };
  revalidatePath(`/lidlar/${keepId}`);
  revalidatePath("/lidlar");
  redirect(`/lidlar/${keepId}`);
}
