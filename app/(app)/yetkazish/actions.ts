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
  vehicleId?: string | null;
  installerId?: string | null;
  installRequired?: boolean;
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
    vehicle_id: input.vehicleId || null,
    installer_id: input.installerId || null,
    install_required: !!input.installRequired,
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

export type VehicleState = { error?: string; ok?: string };

export async function saveVehicle(vehicleId: string | null, _: VehicleState, formData: FormData): Promise<VehicleState> {
  const { company } = await requirePerm("deliveries.edit");
  const name = String(formData.get("name") ?? "").trim();
  if (name.length < 2) return { error: "Nomini kiriting" };
  const row: Record<string, unknown> = {
    name,
    plate: String(formData.get("plate") ?? "").trim().toUpperCase() || null,
    capacity: String(formData.get("capacity") ?? "").trim() || null,
    is_own: String(formData.get("is_own") ?? "on") !== "hired",
  };
  if (formData.has("is_active")) row.is_active = formData.getAll("is_active").includes("on");
  const supabase = await createClient();
  const { error } = vehicleId
    ? await supabase.from("vehicles").update(row).eq("id", vehicleId)
    : await supabase.from("vehicles").insert({ ...row, company_id: company.id });
  if (error) return { error: error.message.includes("vehicles_company_id_name_key") ? "Bunday nomli transport bor" : error.message };
  revalidatePath("/yetkazish/transport");
  return { ok: vehicleId ? "Saqlandi" : "Qo'shildi" };
}
