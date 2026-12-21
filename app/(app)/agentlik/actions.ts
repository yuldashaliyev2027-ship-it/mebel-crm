"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requirePerm } from "@/lib/session";
import { createFromCommand, processQueue } from "@/lib/agency/runner";
import type { CommandKind } from "@/lib/agency/ceo";
import type { AgentCode } from "@/lib/agency/agents";

const KINDS: CommandKind[] = ["task", "content", "copywriter", "smm", "seo", "ads", "analytics", "budget"];
const AGENT_KIND: Record<AgentCode, CommandKind> = {
  CEO: "task", CONTENT: "content", COPY: "copywriter", SMM: "smm", SEO: "seo", TARGET: "ads", ANALYST: "analytics",
};

function back(path: string, msg: string): never {
  redirect(`${path}${path.includes("?") ? "&" : "?"}xabar=${encodeURIComponent(msg)}`);
}

/** Boss → CEO: yangi topshiriq. CEO rejalaydi, agentlarga taqsimlaydi, navbatni darhol ishga tushiradi. */
export async function createTaskAction(formData: FormData) {
  const { company, member } = await requirePerm("team.manage");
  const text = String(formData.get("text") ?? "").trim();
  const agent = String(formData.get("agent") ?? "") as AgentCode;
  let kind = String(formData.get("kind") ?? "task") as CommandKind;
  if (agent && AGENT_KIND[agent]) kind = AGENT_KIND[agent];
  if (!KINDS.includes(kind)) kind = "task";
  const isTest = formData.get("is_test") === "on";
  const returnTo = String(formData.get("return_to") ?? "/agentlik");
  if (text.length < 3 && kind !== "analytics") back(returnTo, "Topshiriq matnini yozing");

  const admin = createAdminClient();
  await admin.rpc("ai_ensure_agents", { p_company: company.id });
  const r = await createFromCommand(admin, { companyId: company.id, kind, text: text || "Joriy oy CRM tahlili", actor: `web:${member.id}`, isTest });
  if (!r.duplicate) await processQueue(admin, 5);
  revalidatePath("/agentlik");
  redirect(`/agentlik/vazifa/${r.parent.code}${r.duplicate ? "?xabar=" + encodeURIComponent("Bu topshiriq bugun allaqachon berilgan — takror yaratilmadi") : ""}`);
}

export async function runQueueAction() {
  await requirePerm("team.manage");
  const r = await processQueue(createAdminClient(), 10);
  revalidatePath("/agentlik");
  back("/agentlik/vazifalar", r.processed ? `Navbat: ${r.processed} ta topshiriq ishlandi` : "Navbatda tayyor topshiriq yo'q");
}

// Eslatma: tugmaning name/value'si server action FormData'siga har doim tushmaydi
// (sinovda "Tasdiqlash" rad etish bo'lib ketgan). Shuning uchun har qaror — alohida action.
export async function approveTaskAction(formData: FormData) {
  return decideTask(formData, true);
}
export async function rejectTaskAction(formData: FormData) {
  return decideTask(formData, false);
}

async function decideTask(formData: FormData, approve: boolean) {
  await requirePerm("team.manage");
  const id = String(formData.get("id"));
  const code = String(formData.get("code"));
  const note = String(formData.get("note") ?? "").trim() || null;
  // Foydalanuvchi sessiyasi bilan: baza faqat egasiga (Boss) ruxsat beradi
  const supabase = await createClient();
  const { error } = await supabase.rpc("ai_decide_task", { p_task: id, p_approve: approve, p_note: note, p_actor: "boss" });
  if (!error) await processQueue(createAdminClient(), 5);
  revalidatePath("/agentlik");
  back(`/agentlik/vazifa/${code}`, error ? error.message : approve ? "Tasdiqlandi" : "Rad etildi — qayta ishlashga qaytarildi");
}

export async function approveExternalAction(formData: FormData) {
  return decideExternal(formData, true);
}
export async function rejectExternalAction(formData: FormData) {
  return decideExternal(formData, false);
}

async function decideExternal(formData: FormData, approve: boolean) {
  await requirePerm("team.manage");
  const supabase = await createClient();
  const { error } = await supabase.rpc("ai_decide_action", { p_action: String(formData.get("id")), p_approve: approve, p_actor: "boss" });
  revalidatePath("/agentlik");
  back("/agentlik", error ? error.message : "Qaror saqlandi. Eslatma: tashqi ijrochilar hali ulanmagan — amal avtomatik bajarilmaydi.");
}

export async function retryTaskAction(formData: FormData) {
  await requirePerm("team.manage");
  const code = String(formData.get("code"));
  const supabase = await createClient();
  const { error } = await supabase.from("ai_tasks").update({ status: "READY", next_attempt_at: new Date().toISOString() }).eq("id", String(formData.get("id")));
  if (!error) await processQueue(createAdminClient(), 5);
  revalidatePath("/agentlik");
  back(`/agentlik/vazifa/${code}`, error ? error.message : "Qayta navbatga qo'yildi");
}

export async function pauseAction(formData: FormData) {
  const { company } = await requirePerm("team.manage");
  const paused = formData.get("paused") === "1";
  const supabase = await createClient();
  const { error } = await supabase.rpc("ai_set_paused", {
    p_company: company.id, p_paused: paused, p_reason: paused ? String(formData.get("reason") ?? "").trim() || "Web panel: favqulodda to'xtatish" : null, p_actor: "boss",
  });
  revalidatePath("/agentlik");
  back("/agentlik", error ? error.message : paused ? "⛔ Agentlik to'xtatildi" : "▶️ Agentlik davom etmoqda");
}
