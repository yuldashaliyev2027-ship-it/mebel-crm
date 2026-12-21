import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { sendMessage } from "@/lib/telegram";
import { AGENTS } from "./agents.ts";
import type { CommandKind } from "./ceo.ts";
import { createFromCommand, processQueue, crmMetrics } from "./runner.ts";
import { buildAgencyReport } from "./reports.ts";
import { tashkentDate } from "./ids.ts";
import { llmStatus } from "./llm.ts";
import { BUSINESS_COMMANDS, BUSINESS_MENU, businessCommand } from "./tg-business.ts";

// Telegram boshqaruv markazi. Faqat tasdiqlangan administratorlar:
// botga ulangan, faol, kompaniya egasi yoki team.manage ruxsatli xodim.
// /approve va /reject — faqat kompaniya egasi (Boss).

const COMMANDS = ["/start", "/agents", "/task", "/tasks", "/content", "/copywriter", "/smm", "/seo", "/ads", "/analytics", "/kpi", "/report", "/budget", "/approve", "/reject", "/stop", "/resume", "/help", ...BUSINESS_COMMANDS];

const MENU = `<b>IBRAT AI AGENCY — boshqaruv markazi</b>

/agents — agentlar holati
/task &lt;matn&gt; — yangi topshiriq (CEO taqsimlaydi)
/tasks — ochiq topshiriqlar
/content, /copywriter, /smm, /seo, /ads &lt;matn&gt; — yo'naltirilgan topshiriq
/analytics — CRM tahlili (Analyst AI)
/kpi — bu oy ko'rsatkichlari
/report — hozirgi kunlik hisobot
/budget — budjet va pullik xizmatlar holati
/approve &lt;Task ID&gt; — tasdiqlash (faqat Boss)
/reject &lt;Task ID&gt; [sabab] — rad etish (faqat Boss)
/stop [sabab] — favqulodda to'xtatish
/resume — davom ettirish

<b>Biznes</b>
${BUSINESS_MENU.replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/&lt;(\/?)b&gt;/g, "<$1b>")}`;

type Admin = SupabaseClient;
type Member = { id: string; company_id: string; full_name: string; role: string; permissions: string[] };

export function isAgencyCommand(text: string): boolean {
  const cmd = text.split(/\s+/)[0].split("@")[0].toLowerCase();
  return COMMANDS.includes(cmd);
}

async function findAdmin(admin: Admin, chat: number): Promise<Member | null> {
  const { data } = await admin
    .from("members")
    .select("id, company_id, full_name, role, permissions")
    .eq("telegram_chat_id", chat)
    .eq("is_active", true);
  return ((data ?? []) as Member[]).find((m) => m.role === "owner" || m.permissions.includes("team.manage")) ?? null;
}

const h = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** true — buyruq agentlikka tegishli edi va javob berildi. */
export async function handleAgencyCommand(admin: Admin, chat: number, text: string, updateId?: number): Promise<boolean> {
  const [rawCmd, ...rest] = text.trim().split(/\s+/);
  const cmd = rawCmd.split("@")[0].toLowerCase();
  const arg = rest.join(" ").trim();
  if (!COMMANDS.includes(cmd)) return false;

  const m = await findAdmin(admin, chat);
  if (!m) {
    // /start bu yerga faqat kodsiz keladi; begona odamga hech narsa oshkor qilinmaydi
    if (cmd === "/start") return false;
    await sendMessage(chat, "Bu buyruq faqat kompaniya rahbariyati uchun.");
    return true;
  }
  const cid = m.company_id;
  const actor = `tg:${m.id}`;
  const log = (action: string, details: Record<string, unknown> = {}) =>
    admin.rpc("_ai_log", { p_company: cid, p_task: null, p_actor: "telegram", p_action: action, p_details: { member: m.full_name, ...details } });

  const biz = await businessCommand(admin, cid, cmd, arg);
  if (biz !== null) {
    await log("telegram.query", { cmd });
    await sendMessage(chat, biz);
    return true;
  }

  switch (cmd) {
    case "/start":
    case "/help":
      await sendMessage(chat, MENU);
      return true;

    case "/agents": {
      const [{ data: agents }, { data: open }, { data: ctrl }] = await Promise.all([
        admin.from("ai_agents").select("code, name, status").eq("company_id", cid),
        admin.from("ai_tasks").select("agent_code, status").eq("company_id", cid).eq("is_test", false).not("status", "in", "(DONE)"),
        admin.from("ai_control").select("paused, paused_reason").eq("company_id", cid).maybeSingle(),
      ]);
      const llm = llmStatus();
      const lines = [`<b>Agentlar</b>${ctrl?.paused ? `\n⛔ TO'XTATILGAN: ${h(ctrl.paused_reason ?? "")}` : ""}`];
      for (const a of AGENTS) {
        const row = (agents ?? []).find((x) => x.code === a.code);
        const cnt = (open ?? []).filter((t) => t.agent_code === a.code).length;
        const mode = a.executor === "deterministic" ? "ishlaydi" : llm.ready ? "LLM ulangan" : "LLM ulanmagan → qoralama so'rov";
        lines.push(`• <b>${a.name}</b> — ${row?.status ?? "?"}, ${mode}, ochiq: ${cnt}`);
      }
      await sendMessage(chat, lines.join("\n"));
      return true;
    }

    case "/task":
    case "/content":
    case "/copywriter":
    case "/smm":
    case "/seo":
    case "/ads":
    case "/analytics": {
      const kind = (cmd === "/task" ? "task" : cmd.slice(1)) as CommandKind;
      if (!arg && cmd !== "/analytics") {
        await sendMessage(chat, `Matn yozing: ${cmd} divanlar uchun Reels`);
        return true;
      }
      // Agentlarni ulash — faqat topshiriq berish (aniq yozish amali) vaqtida, tasdiqlangan rahbar uchun (QA P0-04)
      await admin.rpc("ai_ensure_agents", { p_company: cid });
      // Telegram update_id — bir xabar qayta yetkazilsa ham ikkinchi topshiriq yaratilmaydi (QA P1-02)
      const r = await createFromCommand(admin, { companyId: cid, kind, text: arg || "Joriy oy CRM tahlili", actor,
        sourceRequest: updateId != null ? `tg:${updateId}` : null });
      if (!r.duplicate) await processQueue(admin, { limit: 5, deadlineMs: 20_000 });
      const { data: kids } = await admin.from("ai_tasks").select("code, agent_code, status").eq("parent_id", r.parent.id).order("created_at");
      await sendMessage(
        chat,
        `${r.duplicate ? "♻️ Bu topshiriq bugun allaqachon berilgan (takror yaratilmadi)." : "✅ Topshiriq qabul qilindi."}\n<b>${r.parent.code}</b> — ${h(r.parent.title)}\n` +
          (kids ?? []).map((k) => `• ${k.code} ${k.agent_code}: ${k.status}`).join("\n"),
      );
      return true;
    }

    case "/tasks": {
      const { data } = await admin
        .from("ai_tasks")
        .select("code, agent_code, status, title, is_test")
        .eq("company_id", cid)
        .not("status", "eq", "DONE")
        .order("created_at", { ascending: false })
        .limit(15);
      await sendMessage(chat, data?.length ? "<b>Ochiq topshiriqlar</b>\n" + data.map((t) => `• ${t.code}${t.is_test ? " 🧪TEST" : ""} [${t.status}] ${t.agent_code}: ${h(t.title.slice(0, 60))}`).join("\n") : "Ochiq topshiriq yo'q.");
      return true;
    }

    case "/kpi": {
      const today = tashkentDate();
      const k = await crmMetrics(admin, cid, today.slice(0, 8) + "01", today);
      const pct = (x: number | null) => (x === null ? "N/A" : (x * 100).toFixed(1) + "%");
      await sendMessage(
        chat,
        `<b>KPI — ${k.period.from} – ${k.period.to}</b> (CRM)\n• Lidlar: ${k.leads}\n• Sotuvga aylangan: ${k.wonLeads} (${pct(k.leadConversion)})\n• Buyurtmalar: ${k.orders}\n• O'rtacha chek: ${k.avgOrderValue === null ? "N/A" : Math.round(k.avgOrderValue).toLocaleString("ru-RU") + " so'm"}\n• Kassaga tushum: ${Math.round(k.cashIn).toLocaleString("ru-RU")} so'm\n• CPL / CAC / ROAS: N/A — reklama xarajati ma'lumoti yo'q`,
      );
      return true;
    }

    case "/report": {
      const r = await buildAgencyReport(admin, cid, "daily");
      await sendMessage(chat, r.body.slice(0, 3900));
      return true;
    }

    case "/budget": {
      const llm = llmStatus();
      const { data: ext } = await admin.from("ai_external_actions").select("kind, amount, status").eq("company_id", cid).in("status", ["PENDING", "APPROVED", "EXECUTED"]);
      const pending = (ext ?? []).filter((x) => x.status === "PENDING");
      await sendMessage(
        chat,
        `<b>Budjet nazorati</b>\n• Reklama sarfi: 0 so'm (agentlar reklama yoqa olmaydi — ijrochi ulanmagan)\n• Pullik AI: ${llm.ready ? `yoqilgan, oylik limit $${llm.monthlyUsd}` : "o'chiq (0 $)"}\n• Tasdiq kutayotgan pullik amallar: ${pending.length} ta, ${pending.reduce((s, x) => s + Number(x.amount), 0).toLocaleString("ru-RU")} so'm`,
      );
      return true;
    }

    case "/approve":
    case "/reject": {
      if (m.role !== "owner") {
        await sendMessage(chat, "Tasdiqlash faqat kompaniya egasiga (Boss) ruxsat etilgan.");
        return true;
      }
      const [code, ...why] = arg.split(/\s+/);
      if (!code) {
        const { data } = await admin.from("ai_tasks").select("code, title").eq("company_id", cid).eq("status", "APPROVAL").limit(10);
        const { data: cs } = await admin.from("content_items").select("id, title, platform").eq("company_id", cid).eq("stage", "APPROVAL").limit(10);
        const lines = [...(data ?? []).map((t) => `• ${t.code} — ${h(t.title)}`), ...(cs ?? []).map((c) => `• ${String(c.id).slice(0, 8)} — kontent: ${h(c.title)}`)];
        await sendMessage(chat, lines.length ? "<b>Tasdiq kutmoqda</b>\n" + lines.join("\n") + `\n\n${cmd} &lt;ID&gt;${cmd === "/reject" ? " sabab" : ""}` : "Tasdiq kutayotgan narsa yo'q.");
        return true;
      }
      // Kontent: ID ning birinchi 8 belgisi
      if (/^[0-9a-f]{8}$/i.test(code)) {
        const { data: cs } = await admin.from("content_items").select("id").eq("company_id", cid).eq("stage", "APPROVAL").limit(500);
        const hit = (cs ?? []).filter((c) => String(c.id).startsWith(code.toLowerCase()));
        if (hit.length !== 1) {
          await sendMessage(chat, hit.length ? "ID bir nechta kontentga mos — to'liqroq yozing." : "Tasdiq kutayotgan kontent topilmadi.");
          return true;
        }
        const { data, error } = await admin.rpc("content_decide", { p_id: hit[0].id, p_approve: cmd === "/approve", p_note: why.join(" ") || null });
        await sendMessage(chat, error ? `❌ ${h(error.message)}` : `✅ Kontent ${code} → ${data === "READY" ? "nashrga tayyor (avtomatik nashr yo'q)" : "qayta ishlashga qaytdi"}`);
        return true;
      }
      const { data: t } = await admin.from("ai_tasks").select("id").eq("company_id", cid).eq("code", code.toUpperCase()).maybeSingle();
      if (!t) {
        await sendMessage(chat, "Topshiriq topilmadi.");
        return true;
      }
      const { data, error } = await admin.rpc("ai_decide_task", { p_task: t.id, p_approve: cmd === "/approve", p_note: why.join(" ") || null, p_actor: actor });
      await sendMessage(chat, error ? `❌ ${h(error.message)}` : `✅ ${code.toUpperCase()} → ${data}`);
      if (!error) await processQueue(admin, { limit: 5, deadlineMs: 20_000 });
      return true;
    }

    case "/stop": {
      await admin.rpc("ai_set_paused", { p_company: cid, p_paused: true, p_reason: arg || "Telegram /stop", p_actor: actor });
      await log("telegram.stop");
      await sendMessage(chat, "⛔ Agentlik to'xtatildi. Yangi ish boshlanmaydi, tashqi amallar bloklandi. Davom ettirish: /resume");
      return true;
    }
    case "/resume": {
      await admin.rpc("ai_set_paused", { p_company: cid, p_paused: false, p_reason: null, p_actor: actor });
      await sendMessage(chat, "▶️ Agentlik davom etmoqda.");
      return true;
    }
  }
  return false;
}
