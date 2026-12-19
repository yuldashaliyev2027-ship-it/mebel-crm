"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export type AuthState = { error?: string; info?: string };

export async function signIn(_: AuthState, formData: FormData): Promise<AuthState> {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  if (!email || !password) return { error: "Email va parolni kiriting" };

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) return { error: "Email yoki parol noto'g'ri" };

  redirect("/");
}

export async function signUp(_: AuthState, formData: FormData): Promise<AuthState> {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  if (!email || password.length < 8) {
    return { error: "Email kiriting, parol kamida 8 belgi bo'lsin" };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({ email, password });
  if (error) return { error: error.message };

  // Supabase'da email tasdiqlash yoqilgan bo'lsa, sessiya darhol ochilmaydi
  if (!data.session) {
    return { info: "Emailingizga tasdiqlash xati yuborildi. Tasdiqlab, keyin kiring." };
  }
  redirect("/kompaniya-ochish");
}

/** Bitta forma ikki rejimda ishlaydi: yashirin "mode" maydoniga qarab. */
export async function authAction(prev: AuthState, formData: FormData): Promise<AuthState> {
  return formData.get("mode") === "up" ? signUp(prev, formData) : signIn(prev, formData);
}
