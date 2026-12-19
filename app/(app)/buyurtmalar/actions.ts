"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireAnyPerm, requirePerm } from "@/lib/session";
import { normalizePhone } from "@/lib/leads";
import { ORDER_STATUS, type OrderInput, type OrderStatus } from "@/lib/orders";
import { kickDispatch } from "@/lib/telegram";

export async function saveOrder(input: OrderInput): Promise<{ id?: string; error?: string }> {
  const { company } = await requirePerm("orders.edit");

  if (!input.items.length) return { error: "Kamida bitta mahsulot qo'shing" };
  if (input.items.some((i) => !i.title.trim())) return { error: "Har bir qatorda mahsulot nomi bo'lsin" };
  if (input.items.some((i) => !(i.qty > 0))) return { error: "Soni 1 dan kam bo'lmasin" };

  const customer = { ...input.customer };
  if (!customer.id && !input.lead_id) {
    const phone = normalizePhone(customer.phone);
    if (!customer.full_name?.trim()) return { error: "Mijoz ismini kiriting" };
    if (!phone) return { error: "Mijoz telefoni noto'g'ri. Masalan: 90 123 45 67" };
    customer.phone = phone;
  }

  const supabase = await createClient();
  kickDispatch();
  const { data, error } = await supabase.rpc("save_order", {
    p: { ...input, customer, company_id: company.id },
  });
  if (error) return { error: error.message };

  revalidatePath("/buyurtmalar");
  revalidatePath("/");
  if (input.lead_id) revalidatePath("/lidlar");
  return { id: data as string };
}

export async function setOrderStatus(orderId: string, status: OrderStatus): Promise<{ error?: string }> {
  await requireAnyPerm("orders.edit", "production.edit");
  if (!(status in ORDER_STATUS)) return { error: "Noto'g'ri holat" };

  const supabase = await createClient();
  kickDispatch();
  const { data, error } = await supabase
    .from("orders")
    .update({ status })
    .eq("id", orderId)
    .select("id");
  if (error) return { error: error.message };
  if (!data?.length) return { error: "Buyurtma topilmadi yoki ruxsat yo'q" };

  revalidatePath(`/buyurtmalar/${orderId}`);
  revalidatePath("/buyurtmalar");
  revalidatePath("/");
  return {};
}

/** Zavodni alohida biriktirish (koordinator uchun — buyurtma tarkibiga tegmaydi) */
export async function setOrderFactory(orderId: string, factoryId: string | null): Promise<{ error?: string }> {
  await requireAnyPerm("factories.view", "factories.edit");
  const supabase = await createClient();
  const { error } = await supabase.from("orders").update({ factory_id: factoryId }).eq("id", orderId);
  if (error) return { error: error.message };
  revalidatePath(`/buyurtmalar/${orderId}`);
  return {};
}
