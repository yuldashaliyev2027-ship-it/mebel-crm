"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getSession, requirePerm } from "@/lib/session";
import type { DeliveryStatus, PaymentMethod } from "@/lib/money";
import { kickDispatch } from "@/lib/telegram";

export async function scheduleDelivery(input: {
  orderId: string;
  driverId: string | null;
  /** "YYYY-MM-DDTHH:mm" Toshkent vaqti */
  scheduledLocal: string;
  cost: number | null;
  note?: string | null;
}): Promise<{ error?: string }> {
  const { company } = await requirePerm("deliveries.edit");
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(input.scheduledLocal)) return { error: "Sana va vaqtni tanlang" };

  const supabase = await createClient();
  kickDispatch();
  const { error } = await supabase.from("deliveries").insert({
    company_id: company.id,
    order_id: input.orderId,
    driver_id: input.driverId,
    scheduled_at: new Date(`${input.scheduledLocal}:00+05:00`).toISOString(),
    cost: Math.max(0, Math.round(input.cost ?? 0)),
    note: input.note?.trim() || null,
  });
  if (error) return { error: error.message };

  revalidatePath("/yetkazish");
  revalidatePath(`/buyurtmalar/${input.orderId}`);
  return {};
}

export async function updateDelivery(input: {
  deliveryId: string;
  orderId: string;
  status: DeliveryStatus;
  note?: string | null;
  photoPath?: string | null;
  collected?: number | null;
  method?: PaymentMethod;
}): Promise<{ error?: string }> {
  const { company } = await getSession(); // haydovchi ham chaqiradi — ruxsatni baza tekshiradi
  if (input.photoPath && !input.photoPath.startsWith(`${company.id}/`)) return { error: "Rasm yo'li noto'g'ri" };

  const supabase = await createClient();
  kickDispatch();
  const { error } = await supabase.rpc("set_delivery_status", {
    p_delivery: input.deliveryId,
    p_status: input.status,
    p_note: input.note?.trim() || null,
    p_photo: input.photoPath || null,
    p_collected: Math.max(0, Math.round(input.collected ?? 0)),
    p_method: input.method ?? "cash",
  });
  if (error) return { error: error.message };

  revalidatePath("/yetkazish");
  revalidatePath(`/buyurtmalar/${input.orderId}`);
  revalidatePath("/");
  return {};
}
