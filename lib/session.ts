import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { can, type Permission, type Role } from "@/lib/permissions";

export type Member = {
  id: string;
  company_id: string;
  user_id: string;
  full_name: string;
  phone: string | null;
  role: Role;
  permissions: string[];
  is_active: boolean;
};

export type Session = {
  userId: string;
  email: string | undefined;
  member: Member;
  company: { id: string; name: string; plan: string; trial_ends_at: string };
};

/**
 * Joriy foydalanuvchi va uning kompaniyasi. Bir so'rov ichida keshlanadi.
 * Hozircha bitta kompaniya (birinchi faol a'zolik). Bir nechta filial — Pro tarifda.
 */
export const getSession = cache(async (): Promise<Session> => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/kirish");
  // Xodim birinchi kirishda vaqtinchalik parolni o'zgartiradi
  if (user.user_metadata?.must_change_password) redirect("/parol");

  const { data: member } = await supabase
    .from("members")
    .select("id, company_id, user_id, full_name, phone, role, permissions, is_active")
    .eq("user_id", user.id)
    .eq("is_active", true)
    .order("created_at")
    .limit(1)
    .maybeSingle<Member>();

  if (!member) redirect("/kompaniya-ochish");

  const { data: company } = await supabase
    .from("companies")
    .select("id, name, plan, trial_ends_at")
    .eq("id", member.company_id)
    .single();

  if (!company) redirect("/kompaniya-ochish");

  return { userId: user.id, email: user.email, member, company };
});

/** Ruxsat bo'lmasa bosh sahifaga qaytaradi. Sahifa va action boshida chaqiring. */
export async function requirePerm(perm: Permission): Promise<Session> {
  const session = await getSession();
  if (!can(session.member, perm)) redirect("/?xato=ruxsat");
  return session;
}

/** Ruxsatlardan kamida bittasi bo'lsa o'tkazadi. */
export async function requireAnyPerm(...perms: Permission[]): Promise<Session> {
  const session = await getSession();
  if (!perms.some((p) => can(session.member, p))) redirect("/?xato=ruxsat");
  return session;
}
