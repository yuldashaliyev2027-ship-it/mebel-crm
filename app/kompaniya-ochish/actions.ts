"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export type OnboardState = { error?: string };

export async function createCompany(_: OnboardState, formData: FormData): Promise<OnboardState> {
  const name = String(formData.get("name") ?? "").trim();
  const fullName = String(formData.get("full_name") ?? "").trim();
  const phone = String(formData.get("phone") ?? "").trim() || null;

  if (name.length < 2) return { error: "Kompaniya nomini kiriting" };
  if (fullName.length < 2) return { error: "Ism-familiyangizni kiriting" };

  const supabase = await createClient();
  const { error } = await supabase.rpc("create_company", {
    p_name: name,
    p_full_name: fullName,
    p_phone: phone,
  });
  if (error) return { error: error.message };

  redirect("/");
}
