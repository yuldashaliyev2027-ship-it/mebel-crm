"use server";

import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { MAX_PHOTO_BYTES, PRODUCTION_STAGES, type ProductionStage } from "@/lib/production";
import { kickDispatch } from "@/lib/telegram";

const KEYS = new Set<string>(PRODUCTION_STAGES.map((s) => s.key));
const IMAGE_EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/heic": "heic",
};

export type PortalState = { error?: string; ok?: number };

/**
 * Zavod portalidan bosqichni yangilash. Login yo'q — har chaqiruvda token bazada tekshiriladi
 * (portal_set_stage ichida). Rasm token tasdiqlangandan keyin yuklanadi.
 */
export async function portalUpdate(
  token: string,
  orderId: string,
  prev: PortalState,
  formData: FormData,
): Promise<PortalState> {
  const stage = String(formData.get("stage") ?? "") as ProductionStage;
  const note = String(formData.get("note") ?? "").trim().slice(0, 1000) || null;
  const photo = formData.get("photo");
  if (!KEYS.has(stage)) return { error: "Bosqichni tanlang" };

  const admin = createAdminClient();

  // Token va buyurtma egaligini tekshirish
  const { data: factory } = await admin
    .from("factories")
    .select("id, company_id")
    .eq("portal_token", token)
    .maybeSingle();
  if (!factory) return { error: "Havola eskirgan. Sotuvchidan yangisini so'rang." };

  let path: string | null = null;
  if (photo instanceof File && photo.size > 0) {
    if (photo.size > MAX_PHOTO_BYTES) return { error: "Rasm 10 MB dan katta" };
    const ext = IMAGE_EXT[photo.type];
    if (!ext) return { error: "Faqat rasm yuklash mumkin (JPG, PNG, WEBP, HEIC)" };
    path = `${factory.company_id}/stages/${crypto.randomUUID()}.${ext}`;
    const { error: upErr } = await admin.storage
      .from("order-files")
      .upload(path, await photo.arrayBuffer(), { contentType: photo.type });
    if (upErr) return { error: `Rasm yuklanmadi: ${upErr.message}` };
  }

  kickDispatch();
  const { error } = await admin.rpc("portal_set_stage", {
    p_token: token,
    p_order: orderId,
    p_stage: stage,
    p_note: note,
    p_photo: path,
  });
  if (error) {
    if (path) await admin.storage.from("order-files").remove([path]);
    return { error: error.message };
  }

  revalidatePath(`/zavod/${token}`);
  return { ok: (prev.ok ?? 0) + 1 };
}
