import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { requirePerm } from "@/lib/session";
import { AGENTS, driveUrl } from "@/lib/agency/agents";
import { crmMetrics } from "@/lib/agency/runner";
import { llmStatus } from "@/lib/agency/llm";
import { agentView, type RuntimeRow } from "@/lib/agency/status";
import { randomUUID } from "node:crypto";
import { tashkentDate } from "@/lib/agency/ids";
import { createTaskAction, initAgentsAction, pauseAction, approveExternalAction, rejectExternalAction, runQueueAction } from "./actions";
import { AgencyHeader, AgentStateBadge, Flash, btnGreen, card, fmtDate, som, pct } from "./_ui";

export const dynamic = "force-dynamic";

const KIND_OPTIONS = [
  ["task", "Umumiy (CEO o'zi taqsimlaydi)"],
  ["campaign", "To'liq marketing kampaniya (6 agent)"],
  ["content", "Kontent reja"],
  ["copywriter", "Matn / post"],
  ["smm", "SMM post + kalendar"],
  ["seo", "SEO"],
  ["ads", "Reklama rejasi"],
  ["analytics", "Tahlil / KPI"],
  ["budget", "Budjet"],
] as const;

export default async function AgencyHome({ searchParams }: { searchParams: Promise<{ xabar?: string }> }) {
  const { company, member } = await requirePerm("team.manage");
  const sp = await searchParams;
  const supabase = await createClient();
  // Sahifa ochilganda bazaga HECH NARSA yozilmaydi (QA P0-04). Faqat o'qish, foydalanuvchi sessiyasi bilan.

  const today = tashkentDate();
  const monthStart = today.slice(0, 8) + "01";
  const [ctl, agents, runtime, approvals, actions, reports, metrics] = await Promise.all([
    supabase.from("ai_control").select("paused, paused_reason, monthly_budget").eq("company_id", company.id).maybeSingle(),
    supabase.from("ai_agents").select("code, status").eq("company_id", company.id),
    supabase.rpc("ai_agent_runtime", { p_company: company.id }),
    supabase.from("ai_tasks").select("id, code, title, agent_code, updated_at").eq("company_id", company.id).eq("status", "APPROVAL").order("updated_at").limit(10),
    supabase.from("ai_external_actions").select("id, kind, target, summary, amount, created_at").eq("company_id", company.id).eq("status", "PENDING").limit(10),
    supabase.from("ai_reports").select("id, kind, period_start, period_end, created_at").eq("company_id", company.id).order("created_at", { ascending: false }).limit(5),
    crmMetrics(supabase, company.id, monthStart, today).catch(() => null),
  ]);

  const paused = !!ctl.data?.paused;
  const isOwner = member.role === "owner";
  const statusOf = new Map((agents.data ?? []).map((a) => [a.code, a.status as string]));
  const rows = ((runtime.data ?? []) as RuntimeRow[]).map((r) => ({ ...r, usd_paid: Number(r.usd_paid), usd_synthetic: Number(r.usd_synthetic) }));
  const llm = llmStatus();
  const registered = (agents.data ?? []).length > 0;
  const requestId = randomUUID();

  return (
    <div className="mx-auto max-w-6xl">
      <AgencyHeader active="/agentlik" title="CEO boshqaruv markazi" sub="Boss → CEO AI → mutaxassislar → sifat nazorati → Boss tasdig'i" />
      <Flash msg={sp.xabar} />

      {/* Favqulodda to'xtatish */}
      <div className={`mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4 ${paused ? "border-rose-300 bg-rose-50" : "border-emerald-200 bg-emerald-50"}`}>
        <div>
          <div className="font-semibold">{paused ? "⛔ Agentlik TO'XTATILGAN" : "🟢 Agentlik ishlayapti"}</div>
          <div className="text-sm text-stone-600">
            {paused ? `Sabab: ${ctl.data?.paused_reason ?? "—"}. Hech bir topshiriq va tashqi amal bajarilmaydi.` : "Tashqi amallar (nashr, reklama, to'lov, mijozga xabar) baribir faqat Boss tasdig'i bilan."}
          </div>
        </div>
        <form action={pauseAction} className="flex gap-2">
          <input type="hidden" name="paused" value={paused ? "0" : "1"} />
          {!paused && <input name="reason" placeholder="Sabab (ixtiyoriy)" className="input w-48" />}
          <button className={paused ? btnGreen : "rounded-lg bg-rose-700 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-800"}>
            {paused ? "▶️ Davom ettirish" : "⛔ Favqulodda to'xtatish"}
          </button>
        </form>
      </div>

      {/* CRM KPI — faqat haqiqiy ma'lumot */}
      <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-4">
        {[
          ["Lidlar (oy)", metrics ? String(metrics.leads) : "—"],
          ["Buyurtmalar (oy)", metrics ? String(metrics.orders) : "—"],
          ["Buyurtmalar summasi", som(metrics?.ordersValue)],
          ["Kassa sof (oy)", som(metrics?.cashNet)],
          ["Lid → sotuv", pct(metrics?.leadConversion)],
          ["Reklama xarajati", "Ulanmagan"],
          ["CPL / CAC", "Ulanmagan"],
          ["ROAS", "Ulanmagan"],
        ].map(([k, v]) => (
          <div key={k} className={card + " !p-4"}>
            <div className="text-xs text-stone-500">{k}</div>
            <div className={`mt-1 text-lg font-bold ${v === "Ulanmagan" ? "text-stone-400" : "text-emerald-900"}`}>{v}</div>
          </div>
        ))}
      </div>
      <p className="-mt-3 mb-5 text-xs text-stone-500">Manba: CRM ({monthStart} — {today}, test yozuvlarsiz). Kassa sof = kirim {som(metrics?.cashIn)} − chiqim {som(metrics?.cashOut)} (qaytarishlar kirimdan ayirilgan) — /pul va hisobot bilan bir xil formula. Reklama ko&apos;rsatkichlari Meta/Google Ads ulanmaguncha hisoblanmaydi — soxta raqam ko&apos;rsatilmaydi.</p>

      <div className="grid gap-5 lg:grid-cols-3">
        {/* Yangi topshiriq */}
        <div className={card + " lg:col-span-2"}>
          <h2 className="mb-3 text-lg font-semibold text-emerald-900">CEO AI ga topshiriq</h2>
          <form action={createTaskAction} className="space-y-3">
            <input type="hidden" name="request_id" value={requestId} />
            <div className="grid gap-3 sm:grid-cols-[220px_1fr]">
              <select name="kind" className="input">
                {KIND_OPTIONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
              <input name="text" required minLength={3} placeholder="Masalan: Yangi oshxona mebeli to'plami uchun bir haftalik kontent reja" className="input" />
            </div>
            <label className="flex items-center gap-2 text-sm text-stone-600">
              <input type="checkbox" name="is_test" /> Test topshiriq (hisobotlarga kirmaydi)
            </label>
            <div className="flex flex-wrap gap-2">
              <button className={btnGreen} disabled={paused}>Topshiriq berish</button>
            </div>
          </form>
          <form action={runQueueAction} className="mt-3">
            <button className="btn-ghost text-sm">⚙️ Navbatni hozir ishga tushirish</button>
          </form>
          <p className="mt-3 text-xs text-stone-500">
            AI provider: {llm.ready ? `ulangan (${llm.provider}, ${llm.model}), oylik chegara $${llm.monthlyUsd}` : `${llm.state} — real topshiriqda matn agentlari tayyor prompt paketini qaytaradi (pul sarflanmaydi); TEST topshiriqlar sintetik mock bilan ishlaydi`}.
          </p>
        </div>

        {/* Tasdiqlar */}
        <div className={card}>
          <h2 className="mb-3 text-lg font-semibold text-emerald-900">🔐 Boss tasdig&apos;i kutilmoqda</h2>
          {(approvals.data ?? []).length === 0 && (actions.data ?? []).length === 0 && <p className="text-sm text-stone-500">Hozircha yo&apos;q.</p>}
          <ul className="space-y-2">
            {(approvals.data ?? []).map((a) => (
              <li key={a.id}>
                <Link href={`/agentlik/vazifa/${a.code}`} className="block rounded-lg border border-orange-200 bg-orange-50 p-2 text-sm hover:bg-orange-100">
                  <div className="font-mono text-xs text-orange-800">{a.code} · {a.agent_code}</div>
                  <div className="line-clamp-2">{a.title}</div>
                </Link>
              </li>
            ))}
            {(actions.data ?? []).map((x) => (
              <li key={x.id} className="rounded-lg border border-rose-200 bg-rose-50 p-2 text-sm">
                <div className="font-semibold">Tashqi amal: {x.kind}</div>
                <div className="text-xs text-stone-600">{x.target} · {x.summary}{x.amount ? ` · ${som(x.amount)}` : ""}</div>
                {isOwner && (
                  <form action={approveExternalAction} className="mt-2 flex gap-2">
                    <input type="hidden" name="id" value={x.id} />
                    <button formAction={approveExternalAction} className="rounded bg-emerald-800 px-2 py-1 text-xs text-white">Tasdiqlash</button>
                    <button formAction={rejectExternalAction} className="rounded bg-stone-200 px-2 py-1 text-xs">Rad etish</button>
                  </form>
                )}
              </li>
            ))}
          </ul>
          {!isOwner && <p className="mt-2 text-xs text-stone-500">Tasdiqlash faqat kompaniya egasiga (Boss) ruxsat etilgan.</p>}
        </div>
      </div>

      {/* Agentlar — haqiqiy ish holati (QA P2-01) */}
      <div className="mb-3 mt-6 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold text-emerald-900">7 ta agent</h2>
        {!registered && (
          <form action={initAgentsAction}><button className={btnGreen}>Agentlarni ulash</button></form>
        )}
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {AGENTS.map((a) => {
          const v = agentView({ agent: a, registered: statusOf.has(a.code), dbStatus: statusOf.get(a.code), paused, providerState: llm.state, rows });
          const n = (k: "pending" | "done" | "blocked" | "failed") => (v.real?.[k] ?? 0);
          const tn = (k: "pending" | "done" | "blocked" | "failed") => (v.test?.[k] ?? 0);
          return (
            <Link key={a.code} href={`/agentlik/agent/${a.code}`} className={card + " !p-4 transition hover:border-emerald-400"}>
              <div className="flex items-center justify-between gap-2">
                <div className="font-semibold">{a.name}</div>
                <AgentStateBadge s={v.state} />
              </div>
              <div className="mt-1 text-xs text-stone-500">{a.agentId} · {v.provider}</div>
              <div className="mt-2 line-clamp-2 text-xs text-stone-700">{v.reason}</div>
              <dl className="mt-2 grid grid-cols-2 gap-x-2 text-xs text-stone-600">
                <dt>Real: kutmoqda/bajarildi</dt><dd className="text-right">{n("pending")}/{n("done")}</dd>
                <dt>Real: blok/xato</dt><dd className="text-right">{n("blocked")}/{n("failed")}</dd>
                <dt>🧪 Test: bajarildi</dt><dd className="text-right">{tn("done")}</dd>
                <dt>Oxirgi ish</dt><dd className="text-right">{fmtDate(v.lastRunAt)}</dd>
                <dt>Oxirgi muvaffaqiyat</dt><dd className="text-right">{fmtDate(v.lastSuccessAt)}</dd>
                <dt>Pullik xarajat</dt><dd className="text-right">${v.costUsd.toFixed(2)}</dd>
              </dl>
              {v.lastError && v.lastErrorAt && <div className="mt-1 line-clamp-1 text-xs text-rose-700">Xato ({fmtDate(v.lastErrorAt)}): {v.lastError}</div>}
              <div className="mt-1 text-xs text-stone-400">Rejim: {v.mode === "REAL" ? "real" : v.mode === "TEST_ONLY" ? "faqat test (mock)" : "—"}</div>
            </Link>
          );
        })}
      </div>

      <div className="mt-6 grid gap-5 lg:grid-cols-2">
        <div className={card}>
          <h2 className="mb-3 text-lg font-semibold text-emerald-900">So&apos;nggi hisobotlar</h2>
          {(reports.data ?? []).length === 0 && <p className="text-sm text-stone-500">Hali hisobot yo&apos;q. Avtomatik: 09:00 ertalabki, 18:00 kunlik, yakshanba haftalik, oyning 1–3 kuni oylik.</p>}
          <ul className="space-y-1 text-sm">
            {(reports.data ?? []).map((r) => (
              <li key={r.id}><Link className="text-emerald-800 hover:underline" href={`/agentlik/hisobotlar?id=${r.id}`}>{r.kind} · {r.period_start}{r.period_end !== r.period_start ? ` — ${r.period_end}` : ""}</Link> <span className="text-xs text-stone-400">{fmtDate(r.created_at)}</span></li>
            ))}
          </ul>
        </div>
        <div className={card}>
          <h2 className="mb-3 text-lg font-semibold text-emerald-900">Bilim bazasi (Google Drive)</h2>
          <ul className="space-y-1 text-sm">
            {AGENTS.map((a) => (
              <li key={a.code}><a className="text-emerald-800 hover:underline" href={driveUrl(a)} target="_blank" rel="noreferrer">{a.agentId} — {a.name} instruktsiyasi (v1.0)</a></li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
