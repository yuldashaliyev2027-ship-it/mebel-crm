"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requirePerm } from "@/lib/session";
import { can } from "@/lib/permissions";
import { kickDispatch } from "@/lib/telegram";
import {
  normalizePhone,
  parseSum,
  SOURCES,
  STAGES,
  type LeadSource,
  type LeadStage,
} from "@/lib/leads";

const SOURCE_KEYS = new Set<string>(SOURCES.map((s) => s.key));
const STAGE_KEYS = new Set<string>(STAGES.map((s) => s.key));

export type Duplicate = {
  kind: "lead" | "customer";
  record_id: string;
  full_name: string;
  stage: LeadStage | null;
  assignee_name: string | null;
  is_mine: boolean;
  can_open: boolean;
};

/** Telefon bo'yicha dublikat qidirish (forma yozilayotganda chaqiriladi). */
export async function checkDuplicate(phone: string): Promise<Duplicate[]> {
  const { company } = await requirePerm("leads.edit");
  if (!normalizePhone(phone)) return [];
  const supabase = await createClient();
  const { data } = await supabase.rpc("find_by_phone", { p_company: company.id, p_phone: phone });
  return (data ?? []) as Duplicate[];
}

function readLead(formData: FormData) {
  const phoneRaw = String(formData.get("phone") ?? "").trim();
  const source = String(formData.get("source") ?? "other");
  const next = String(formData.get("next_contact_at") ?? "");
  return {
    full_name: String(formData.get("full_name") ?? "").trim(),
    phoneRaw,
    phone: phoneRaw ? normalizePhone(phoneRaw) : null,
    source: (SOURCE_KEYS.has(source) ? source : "other") as LeadSource,
    interest: String(formData.get("interest") ?? "").trim() || null,
    budget: parseSum(String(formData.get("budget") ?? "")),
    // <input type="datetime-local"> Toshkent vaqtida keladi
    next_contact_at: next ? new Date(`${next}:00+05:00`).toISOString() : null,
    assigned_to: String(formData.get("assigned_to") ?? "") || null,
  };
}

export type LeadFormState = { error?: string };

export async function createLead(_: LeadFormState, formData: FormData): Promise<LeadFormState> {
  const { company, member } = await requirePerm("leads.edit");
  const v = readLead(formData);

  if (v.full_name.length < 2) return { error: "Mijoz ismini kiriting" };
  if (v.phoneRaw && !v.phone) return { error: "Telefon raqami noto'g'ri. Masalan: 90 123 45 67" };
  if (!v.phone && !v.interest) return { error: "Telefon yoki qiziqishdan kamida bittasini yozing" };

  // Barcha lidlarni ko'rmaydigan sotuvchi lidni faqat o'ziga biriktiradi
  const assigned_to = can(member, "leads.view_all") ? (v.assigned_to ?? member.id) : member.id;

  kickDispatch();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("leads")
    .insert({
      company_id: company.id,
      full_name: v.full_name,
      phone: v.phone,
      source: v.source,
      interest: v.interest,
      budget: v.budget,
      next_contact_at: v.next_contact_at,
      assigned_to,
    })
    .select("id")
    .single();
  if (error) return { error: error.message };

  revalidatePath("/lidlar");
  revalidatePath("/");
  redirect(`/lidlar/${data.id}`);
}

export async function updateLead(
  leadId: string,
  _: LeadFormState,
  formData: FormData,
): Promise<LeadFormState & { saved?: boolean }> {
  const { member } = await requirePerm("leads.edit");
  const v = readLead(formData);

  if (v.full_name.length < 2) return { error: "Mijoz ismini kiriting" };
  if (v.phoneRaw && !v.phone) return { error: "Telefon raqami noto'g'ri" };

  const patch: Record<string, unknown> = {
    full_name: v.full_name,
    phone: v.phone,
    source: v.source,
    interest: v.interest,
    budget: v.budget,
    next_contact_at: v.next_contact_at,
  };
  if (can(member, "leads.view_all")) patch.assigned_to = v.assigned_to ?? member.id;

  kickDispatch();
  const supabase = await createClient();
  const { error } = await supabase.from("leads").update(patch).eq("id", leadId);
  if (error) return { error: error.message };

  revalidatePath(`/lidlar/${leadId}`);
  revalidatePath("/lidlar");
  return { saved: true };
}

/** Voronkada sudrab o'tkazish. "won", "converted" va "lost" uchun alohida yo'llar bor. */
export async function moveLead(leadId: string, stage: LeadStage): Promise<{ error?: string }> {
  await requirePerm("leads.edit");
  if (!STAGE_KEYS.has(stage) || stage === "won" || stage === "converted" || stage === "lost") {
    return { error: "Noto'g'ri bosqich" };
  }
  const supabase = await createClient();
  const { error } = await supabase.from("leads").update({ stage }).eq("id", leadId);
  if (error) return { error: error.message };
  revalidatePath("/lidlar");
  revalidatePath(`/lidlar/${leadId}`);
  return {};
}

export async function loseLead(leadId: string, reason: string): Promise<{ error?: string }> {
  await requirePerm("leads.edit");
  const r = reason.trim();
  if (r.length < 2) return { error: "Sababini yozing" };
  const supabase = await createClient();
  const { error } = await supabase
    .from("leads")
    .update({ stage: "lost", lost_reason: r, next_contact_at: null })
    .eq("id", leadId);
  if (error) return { error: error.message };
  revalidatePath("/lidlar");
  revalidatePath(`/lidlar/${leadId}`);
  return {};
}

export async function winLead(leadId: string): Promise<{ error?: string }> {
  await requirePerm("leads.edit");
  const supabase = await createClient();
  const { data: lead } = await supabase.from("leads").select("is_test").eq("id", leadId).maybeSingle();
  if (!lead) return { error: "Lid tekshirilmadi." };
  if (lead.is_test) return { error: "TEST lididan haqiqiy mijoz ochilmaydi." };
  const { error } = await supabase.rpc("win_lead", { p_lead: leadId });
  if (error) return { error: error.message };
  await supabase.from("leads").update({ next_contact_at: null }).eq("id", leadId);
  revalidatePath("/lidlar");
  revalidatePath(`/lidlar/${leadId}`);
  revalidatePath("/");
  return {};
}

export type NoteState = { error?: string; ok?: number };

export async function addLeadNote(
  leadId: string,
  prev: NoteState,
  formData: FormData,
): Promise<NoteState> {
  const { company, member } = await requirePerm("leads.edit");
  const body = String(formData.get("body") ?? "").trim();
  const kind = formData.get("kind") === "call" ? "call" : "note";
  if (!body) return { error: "Matn bo'sh" };

  const supabase = await createClient();
  const { error } = await supabase.from("lead_events").insert({
    company_id: company.id,
    lead_id: leadId,
    kind,
    body,
    author_id: member.id,
  });
  if (error) return { error: error.message };

  // Birinchi qo'ng'iroqdan keyin lid avtomatik "Bog'lanildi"ga o'tadi
  if (kind === "call") {
    await supabase.from("leads").update({ stage: "contacted" }).eq("id", leadId).in("stage", ["new", "awaiting_contact"]);
  }

  // Qo'ng'iroqdan keyin keyingi aloqa sanasi ham yangilanishi mumkin
  const next = String(formData.get("next_contact_at") ?? "");
  if (next) {
    await supabase
      .from("leads")
      .update({ next_contact_at: new Date(`${next}:00+05:00`).toISOString() })
      .eq("id", leadId);
  }

  revalidatePath(`/lidlar/${leadId}`);
  return { ok: (prev.ok ?? 0) + 1 };
}
