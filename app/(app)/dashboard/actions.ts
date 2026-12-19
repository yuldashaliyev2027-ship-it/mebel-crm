"use server";

import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

/** Oylik tushum rejasini saqlash (faqat egasi) */
export async function saveTarget(formData: FormData) {
  const { company, member } = await getSession();
  if (member.role !== "owner") return;
  const raw = String(formData.get("target") ?? "").replace(/\D/g, "");
  const target = raw ? Math.min(Number(raw), 1e15) : 0;
  const supabase = await createClient();
  await supabase.rpc("set_monthly_target", { p_company: company.id, p_target: target });
  revalidatePath("/dashboard");
}
