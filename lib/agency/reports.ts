import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { crmMetrics } from "./runner.ts";
import { tashkentDate } from "./ids.ts";

export type ReportKind = "morning" | "daily" | "weekly" | "monthly";

const TITLES: Record<ReportKind, string> = {
  morning: "☀️ Morning Brief",
  daily: "📊 Kunlik hisobot",
  weekly: "📅 Haftalik hisobot",
  monthly: "🗓 Oylik hisobot",
};

function addDays(d: string, n: number) {
  return new Date(new Date(d + "T00:00:00Z").getTime() + n * 86_400_000).toISOString().slice(0, 10);
}

/** Hisobot davri (Toshkent sanasi bo'yicha) */
export function periodFor(kind: ReportKind, today = tashkentDate()): { from: string; to: string } {
  switch (kind) {
    case "morning":
      return { from: addDays(today, -1), to: addDays(today, -1) }; // kecha
    case "daily":
      return { from: today, to: today };
    case "weekly": {
      const dow = new Date(today + "T00:00:00Z").getUTCDay(); // 0 = yakshanba
      const monday = addDays(today, -((dow + 6) % 7));
      return { from: monday, to: addDays(monday, 6) };
    }
    case "monthly": {
      // o'tgan oy
      const first = today.slice(0, 8) + "01";
      const lastPrev = addDays(first, -1);
      return { from: lastPrev.slice(0, 8) + "01", to: lastPrev };
    }
  }
}

const n = (x: number) => Math.round(x).toString().replace(/\B(?=(\d{3})+(?!\d))/g, " ");
const h = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export async function buildAgencyReport(admin: SupabaseClient, companyId: string, kind: ReportKind, today = tashkentDate()) {
  const { from, to } = periodFor(kind, today);
  const fromTs = from + "T00:00:00+05:00";
  const toTs = addDays(to, 1) + "T00:00:00+05:00";

  const [m, done, open, approvals, errors, extPending, ctrl] = await Promise.all([
    crmMetrics(admin, companyId, from, to),
    admin.from("ai_tasks").select("code, agent_code, title").eq("company_id", companyId).eq("is_test", false).eq("status", "DONE").gte("updated_at", fromTs).lt("updated_at", toTs).limit(50),
    admin.from("ai_tasks").select("status").eq("company_id", companyId).eq("is_test", false).in("status", ["READY", "IN_PROGRESS", "REVIEW", "BLOCKED", "FAILED", "BACKLOG"]),
    // Tasdiq kutayotganlar — TEST bo'lsa ham Boss ko'rishi kerak, lekin belgilanadi
    admin.from("ai_tasks").select("code, title, is_test").eq("company_id", companyId).eq("status", "APPROVAL").limit(20),
    admin.from("ai_errors").select("agent_code, message").eq("company_id", companyId).gte("created_at", fromTs).lt("created_at", toTs).limit(20),
    admin.from("ai_external_actions").select("kind, target, summary, amount").eq("company_id", companyId).eq("status", "PENDING").limit(20),
    admin.from("ai_control").select("paused, paused_reason").eq("company_id", companyId).maybeSingle(),
  ]);

  const openCounts: Record<string, number> = {};
  for (const r of open.data ?? []) openCounts[r.status] = (openCounts[r.status] ?? 0) + 1;
  const byAgent: Record<string, number> = {};
  for (const r of done.data ?? []) byAgent[r.agent_code] = (byAgent[r.agent_code] ?? 0) + 1;

  const lines: string[] = [];
  lines.push(`<b>${TITLES[kind]}</b> — Ibrat Mebel`);
  lines.push(`Davr: ${from === to ? from : `${from} – ${to}`}`);
  if (ctrl.data?.paused) lines.push(`⛔ Agentlik TO'XTATILGAN: ${h(ctrl.data.paused_reason ?? "")}`);
  lines.push("");
  lines.push("<b>Sotuv (CRM, real ma'lumot)</b>");
  lines.push(`• Lidlar: ${m.leads}, sotuvga aylangan: ${m.wonLeads}${m.leadConversion !== null ? ` (${(m.leadConversion * 100).toFixed(1)}%)` : ""}`);
  if (m.bySource.length) lines.push(`• Manbalar: ${m.bySource.slice(0, 5).map((s) => `${s.source} ${s.leads}`).join(", ")}`);
  lines.push(`• Buyurtmalar: ${m.orders} ta, ${n(m.ordersValue)} so'm`);
  lines.push(`• Kassaga tushum: ${n(m.cashIn)} so'm; chiqim: ${n(m.cashOut)} so'm; farq: ${n(m.cashNet)} so'm`);
  lines.push("• Marketing xarajati: ma'lumot yo'q (reklama kabinetlari ulanmagan) — CPL/CAC/ROAS: N/A");
  lines.push("• Foyda: bu hisobotda kassa farqi; sof foyda — CRM Dashboard'da (tannarx bilan)");
  lines.push("");
  lines.push("<b>Agentlar</b>");
  lines.push(`• Bajarildi: ${done.data?.length ?? 0}${Object.keys(byAgent).length ? " (" + Object.entries(byAgent).map(([a, c]) => `${a} ${c}`).join(", ") + ")" : ""}`);
  const oc = Object.entries(openCounts).map(([s, c]) => `${s} ${c}`).join(", ");
  lines.push(`• Ochiq: ${oc || "yo'q"}`);
  if (errors.data?.length) {
    lines.push("");
    lines.push(`<b>⚠️ Muammolar (${errors.data.length})</b>`);
    for (const e of errors.data.slice(0, 5)) lines.push(`• ${e.agent_code ?? ""}: ${h(String(e.message).slice(0, 120))}`);
  }
  const waiting = [...(approvals.data ?? []).map((a) => `${a.code}${a.is_test ? " 🧪TEST" : ""} — ${h(a.title)}`), ...(extPending.data ?? []).map((x) => `${x.kind} → ${h(x.target)}: ${h(x.summary)}`)];
  lines.push("");
  lines.push(`<b>🔐 Boss tasdig'i kutilmoqda: ${waiting.length}</b>`);
  for (const w of waiting.slice(0, 8)) lines.push(`• ${w}`);
  lines.push("");
  lines.push("<b>Tavsiyalar</b>");
  const recs: string[] = [];
  if (m.leads > 0 && m.bySource.length) {
    const best = [...m.bySource].filter((s) => s.leads >= 3 && s.conversion !== null).sort((a, b) => (b.conversion ?? 0) - (a.conversion ?? 0))[0];
    if (best) recs.push(`Eng yaxshi konversiya: ${best.source} (${((best.conversion ?? 0) * 100).toFixed(0)}%) — shu kanalga e'tibor.`);
  }
  recs.push("Reklama xarajatini kiritish (yoki Meta Ads ulash) — usiz CPL/CAC hisoblanmaydi.");
  if (waiting.length) recs.push("Tasdiq kutayotgan qarorlarni ko'rib chiqing: /approve yoki web panel.");
  for (const r of recs) lines.push(`• ${r}`);

  return {
    kind,
    from,
    to,
    title: `${TITLES[kind]} ${from === to ? from : `${from} – ${to}`}`,
    body: lines.join("\n"),
    data: { crm: m, done: done.data?.length ?? 0, open: openCounts, approvals: waiting.length, errors: errors.data?.length ?? 0 },
  };
}

/**
 * Hisobotni saqlash va Telegram navbatiga qo'yish. (kompaniya, tur, davr) noyob —
 * cron ikki marta ishlasa ham bitta hisobot va bitta xabar.
 */
export async function publishAgencyReports(admin: SupabaseClient, kind: ReportKind, today = tashkentDate()) {
  const { data: companies } = await admin.from("ai_control").select("company_id");
  let created = 0;
  for (const c of companies ?? []) {
    const r = await buildAgencyReport(admin, c.company_id, kind, today);
    const { data: row, error } = await admin
      .from("ai_reports")
      .insert({ company_id: c.company_id, kind, period_start: r.from, period_end: r.to, title: r.title, body: r.body, data: r.data })
      .select("id")
      .maybeSingle();
    if (error) {
      if (error.code === "23505") continue; // allaqachon yuborilgan
      throw new Error(error.message);
    }
    created++;
    // Faqat egasi va team.manage ruxsatli, Telegram ulangan xodimlarga (Boss)
    const { data: admins } = await admin
      .from("members")
      .select("telegram_chat_id, role, permissions")
      .eq("company_id", c.company_id)
      .eq("is_active", true)
      .not("telegram_chat_id", "is", null);
    for (const m of admins ?? []) {
      if (m.role !== "owner" && !(m.permissions as string[]).includes("team.manage")) continue;
      await admin.from("notifications").insert({ company_id: c.company_id, chat_id: m.telegram_chat_id, text: r.body.slice(0, 3900), kind: "ai_report", ref_id: row?.id });
    }
  }
  return created;
}
