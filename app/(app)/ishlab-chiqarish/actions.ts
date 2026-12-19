"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requirePerm } from "@/lib/session";
import { PRODUCTION_STAGES, type ProductionStage } from "@/lib/production";
import { kickDispatch } from "@/lib/telegram";

const KEYS = new Set<string>(PRODUCTION_STAGES.map((s) => s.key));

export async function setStage(
  orderId: string,
  stage: ProductionStage,
  note?: string | null,
  photoPath?: string | null,
): Promise<{ error?: string }> {
  const { company } = await requirePerm("production.edit");
  if (!KEYS.has(stage)) return { error: "Noto'g'ri bosqich" };
  // Rasm faqat o'z kompaniyasi papkasidan bo'lishi kerak
  if (photoPath && !photoPath.startsWith(`${company.id}/`)) return { error: "Rasm yo'li noto'g'ri" };

  const supabase = await createClient();
  kickDispatch();
  const { error } = await supabase.rpc("set_production_stage", {
    p_order: orderId,
    p_stage: stage,
    p_note: note?.trim() || null,
    p_photo: photoPath || null,
  });
  if (error) return { error: error.message };

  revalidatePath("/ishlab-chiqarish");
  revalidatePath(`/buyurtmalar/${orderId}`);
  revalidatePath("/");
  return {};
}

export async function setFactoryDue(orderId: string, date: string | null): Promise<{ error?: string }> {
  await requirePerm("production.edit");
  if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) return { error: "Sana noto'g'ri" };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("orders")
    .update({ factory_due: date || null })
    .eq("id", orderId)
    .select("id");
  if (error) return { error: error.message };
  if (!data?.length) return { error: "Ruxsat yo'q" };
  revalidatePath("/ishlab-chiqarish");
  revalidatePath(`/buyurtmalar/${orderId}`);
  return {};
}
