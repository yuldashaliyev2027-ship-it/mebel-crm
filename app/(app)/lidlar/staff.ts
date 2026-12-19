import "server-only";
import { createClient } from "@/lib/supabase/server";
import { can, type Role } from "@/lib/permissions";
import type { Member } from "@/lib/session";

/**
 * Lid biriktirish mumkin bo'lgan xodimlar: faol, lid bilan ishlash ruxsati bor (yoki egasi).
 * Barcha lidlarni ko'rmaydigan xodimga bo'sh ro'yxat qaytadi — u lidni faqat o'ziga yozadi.
 */
export async function assignableStaff(me: Member) {
  if (!can(me, "leads.view_all")) return [];
  const supabase = await createClient();
  const { data } = await supabase
    .from("members")
    .select("id, full_name, role, permissions")
    .eq("is_active", true)
    .order("full_name");
  return (data ?? [])
    .filter((m) => m.role === "owner" || (m.permissions as string[]).includes("leads.edit"))
    .map((m) => ({ id: m.id as string, full_name: m.full_name as string, role: m.role as Role }));
}

/** ISO → "YYYY-MM-DDTHH:mm" (Toshkent vaqti) — datetime-local input uchun */
export function toTashkentLocal(iso: string | null): string {
  if (!iso) return "";
  const t = new Date(new Date(iso).getTime() + 5 * 3_600_000);
  return t.toISOString().slice(0, 16);
}
