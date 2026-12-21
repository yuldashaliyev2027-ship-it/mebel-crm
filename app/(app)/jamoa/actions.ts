"use server";

import { randomInt } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requirePerm } from "@/lib/session";
import { PERMISSIONS, type Role } from "@/lib/permissions";

const ROLES: Exclude<Role, "owner">[] = ["director", "sales", "marketing", "coordinator", "cashier", "warehouse", "driver"];
const KNOWN = new Set<string>(PERMISSIONS.map((p) => p.key));

/** O'qish oson, adashtiradigan belgilarsiz (0/O, 1/l yo'q) vaqtinchalik parol. */
function tempPassword(): string {
  const chars = "ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";
  return Array.from({ length: 10 }, () => chars[randomInt(chars.length)]).join("");
}

function readPermissions(formData: FormData): string[] {
  return formData
    .getAll("permissions")
    .map(String)
    .filter((p) => KNOWN.has(p));
}

export type CreateMemberState =
  | { error?: string; done?: undefined }
  | { done: { fullName: string; email: string; password: string } };

export async function createMember(
  _: CreateMemberState,
  formData: FormData,
): Promise<CreateMemberState> {
  const { company } = await requirePerm("team.manage");

  const fullName = String(formData.get("full_name") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const phone = String(formData.get("phone") ?? "").trim() || null;
  const role = String(formData.get("role") ?? "") as Exclude<Role, "owner">;
  const permissions = readPermissions(formData);

  if (fullName.length < 2) return { error: "Ism-familiyani kiriting" };
  if (!/^\S+@\S+\.\S+$/.test(email)) return { error: "Email noto'g'ri" };
  if (!ROLES.includes(role)) return { error: "Lavozimni tanlang" };

  const password = tempPassword();
  const admin = createAdminClient();

  const { data: created, error: authError } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: fullName, must_change_password: true },
  });
  if (authError || !created.user) {
    return {
      error: authError?.message.includes("already")
        ? "Bu email bilan akkaunt allaqachon bor"
        : (authError?.message ?? "Akkaunt yaratilmadi"),
    };
  }

  // Xodim yozuvini foydalanuvchi sessiyasi bilan qo'shamiz: RLS ruxsatni yana tekshiradi
  const supabase = await createClient();
  const { error } = await supabase.from("members").insert({
    company_id: company.id,
    user_id: created.user.id,
    full_name: fullName,
    phone,
    role,
    permissions,
  });

  if (error) {
    await admin.auth.admin.deleteUser(created.user.id);
    return { error: error.message };
  }

  revalidatePath("/jamoa");
  return { done: { fullName, email, password } };
}

export type UpdateMemberState = { error?: string; saved?: boolean };

export async function updateMember(
  memberId: string,
  _: UpdateMemberState,
  formData: FormData,
): Promise<UpdateMemberState> {
  await requirePerm("team.manage");
  const supabase = await createClient();

  const role = String(formData.get("role") ?? "") as Role;
  const patch: Record<string, unknown> = {
    full_name: String(formData.get("full_name") ?? "").trim(),
    phone: String(formData.get("phone") ?? "").trim() || null,
  };
  // Egasining roli va ruxsatlari bu formadan o'zgarmaydi
  if (role !== "owner") {
    if (!ROLES.includes(role as Exclude<Role, "owner">)) return { error: "Lavozimni tanlang" };
    patch.role = role;
    patch.permissions = readPermissions(formData);
  }

  const { error } = await supabase.from("members").update(patch).eq("id", memberId);
  if (error) return { error: error.message };

  revalidatePath("/jamoa");
  return { saved: true };
}

/** Xodimni o'chirish = faolsizlantirish. Yozishmalari, buyurtmalari va jurnal saqlanadi. */
export async function setMemberActive(memberId: string, active: boolean) {
  const { company } = await requirePerm("team.manage");
  const supabase = await createClient();

  const { data: m, error } = await supabase
    .from("members")
    .update({ is_active: active })
    .eq("id", memberId)
    .eq("company_id", company.id)
    .select("user_id")
    .single();
  if (error) throw new Error(error.message);

  // Tizimga kirishni ham yopamiz / ochamiz
  await createAdminClient().auth.admin.updateUserById(m.user_id, {
    ban_duration: active ? "none" : "876000h",
  });

  revalidatePath("/jamoa");
  redirect("/jamoa");
}

export async function resetMemberPassword(memberId: string): Promise<{ password?: string; error?: string }> {
  const { company } = await requirePerm("team.manage");
  const supabase = await createClient();

  const { data: m } = await supabase
    .from("members")
    .select("user_id, role")
    .eq("id", memberId)
    .eq("company_id", company.id)
    .single();
  if (!m) return { error: "Xodim topilmadi" };
  if (m.role === "owner") return { error: "Egasining parolini bu yerdan tiklab bo'lmaydi" };

  const password = tempPassword();
  const { error } = await createAdminClient().auth.admin.updateUserById(m.user_id, {
    password,
    user_metadata: { must_change_password: true },
  });
  if (error) return { error: error.message };
  return { password };
}
