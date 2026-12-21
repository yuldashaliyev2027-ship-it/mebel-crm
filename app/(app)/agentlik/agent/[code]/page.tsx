import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requirePerm } from "@/lib/session";
import { AGENT_BY_CODE, driveUrl, type AgentCode } from "@/lib/agency/agents";
import { llmStatus } from "@/lib/agency/llm";
import { agentView, type RuntimeRow } from "@/lib/agency/status";
import { randomUUID } from "node:crypto";
import { createTaskAction } from "../../actions";
import { AgencyHeader, AgentStateBadge, Flash, StatusBadge, btnGreen, card, fmtDate } from "../../_ui";

export const dynamic = "force-dynamic";

export default async function AgentPage({ params, searchParams }: { params: Promise<{ code: string }>; searchParams: Promise<{ xabar?: string }> }) {
  const { company } = await requirePerm("team.manage");
  const { code } = await params;
  const sp = await searchParams;
  const a = AGENT_BY_CODE[code as AgentCode];
  if (!a) notFound();
  const supabase = await createClient();
  const [row, tasks, ctl, runtime] = await Promise.all([
    supabase.from("ai_agents").select("status").eq("company_id", company.id).eq("code", a.code).maybeSingle(),
    supabase.from("ai_tasks").select("id, code, title, status, updated_at, is_test").eq("company_id", company.id).eq("agent_code", a.code).order("updated_at", { ascending: false }).limit(30),
    supabase.from("ai_control").select("paused").eq("company_id", company.id).maybeSingle(),
    supabase.rpc("ai_agent_runtime", { p_company: company.id }),
  ]);
  const llm = llmStatus();
  const rows = ((runtime.data ?? []) as RuntimeRow[]).map((r) => ({ ...r, usd_paid: Number(r.usd_paid), usd_synthetic: Number(r.usd_synthetic) }));
  const v = agentView({ agent: a, registered: !!row.data, dbStatus: row.data?.status, paused: !!ctl.data?.paused, providerState: llm.state, rows });
  const works = a.executor === "deterministic" ? "Server kodi (deterministik) — pullik AI talab qilmaydi" : llm.ready ? `AI provider orqali (${llm.provider}, ${llm.model})` : `Real: ${llm.state} — tayyor prompt paketi qaytariladi (BLOCKED), pul sarflanmaydi. TEST: sintetik mock.`;
  const requestId = randomUUID();

  return (
    <div className="mx-auto max-w-5xl">
      <AgencyHeader active="/agentlik" title={`${a.name} · ${a.agentId}`} sub={a.short} />
      <Flash msg={sp.xabar} />
      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <div className={card}>
            <h2 className="mb-2 font-semibold text-emerald-900">Topshiriq berish</h2>
            <form action={createTaskAction} className="space-y-2">
              <input type="hidden" name="agent" value={a.code} />
              <input type="hidden" name="request_id" value={requestId} />
              <input type="hidden" name="return_to" value={`/agentlik/agent/${a.code}`} />
              <textarea name="text" rows={3} required={a.code !== "ANALYST"} placeholder={a.code === "ANALYST" ? "Bo'sh qoldirsangiz — joriy oy CRM tahlili" : "Topshiriq matni"} className="input w-full" />
              <label className="flex items-center gap-2 text-sm text-stone-600"><input type="checkbox" name="is_test" /> Test</label>
              <button className={btnGreen}>Yuborish</button>
            </form>
            <p className="mt-2 text-xs text-stone-500">{a.code === "CEO" ? "CEO topshiriqni o'zi tegishli agentlarga taqsimlaydi." : "Topshiriq CEO orqali o'tadi (rejalash → bajarish → sifat nazorati)."}</p>
          </div>
          <div className={card}>
            <h2 className="mb-2 font-semibold text-emerald-900">Topshiriqlari</h2>
            {(tasks.data ?? []).length === 0 && <p className="text-sm text-stone-500">Hali yo&apos;q.</p>}
            <ul className="divide-y divide-stone-100 text-sm">
              {(tasks.data ?? []).map((t) => (
                <li key={t.id} className="py-2">
                  <Link href={`/agentlik/vazifa/${t.code}`} className="flex items-center justify-between gap-3 hover:underline">
                    <span><span className="font-mono text-xs text-stone-500">{t.code}</span> {t.title}{t.is_test ? " (TEST)" : ""}</span>
                    <span className="flex shrink-0 items-center gap-2"><StatusBadge s={t.status} /><span className="text-xs text-stone-400">{fmtDate(t.updated_at)}</span></span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
          <details className={card}>
            <summary className="cursor-pointer font-semibold text-emerald-900">Ish prompti (v1.1-runtime)</summary>
            <pre className="mt-3 max-h-[500px] overflow-auto whitespace-pre-wrap rounded-lg bg-stone-50 p-3 text-xs">{a.runtimePrompt}</pre>
          </details>
        </div>
        <div className="space-y-5">
          <div className={card + " text-sm"}>
            <div className="mb-2 flex items-center gap-2">Holat: <AgentStateBadge s={v.state} /></div>
            <div className="mb-2 text-stone-600">{v.reason}</div>
            <div className="mb-2">Ijro: {works}</div>
            <dl className="mb-2 grid grid-cols-2 gap-x-2 text-xs text-stone-600">
              <dt>Real kutmoqda / bajarildi</dt><dd className="text-right">{v.real?.pending ?? 0} / {v.real?.done ?? 0}</dd>
              <dt>Real blok / xato</dt><dd className="text-right">{v.real?.blocked ?? 0} / {v.real?.failed ?? 0}</dd>
              <dt>🧪 Test bajarildi</dt><dd className="text-right">{v.test?.done ?? 0}</dd>
              <dt>Oxirgi ish</dt><dd className="text-right">{fmtDate(v.lastRunAt)}</dd>
              <dt>Oxirgi muvaffaqiyat</dt><dd className="text-right">{fmtDate(v.lastSuccessAt)}</dd>
              <dt>Oxirgi xato</dt><dd className="text-right">{fmtDate(v.lastErrorAt)}</dd>
              <dt>Pullik xarajat</dt><dd className="text-right">${v.costUsd.toFixed(2)}</dd>
            </dl>
            {v.lastError && <div className="mb-2 text-xs text-rose-700">{v.lastError}</div>}
            <div className="mb-2">Boss tasdig&apos;i: {a.approvalByDefault ? "har doim kerak" : "tashqi amal bo'lsa"}</div>
            <a className="text-emerald-800 hover:underline" href={driveUrl(a)} target="_blank" rel="noreferrer">📄 To&apos;liq instruktsiya (Drive, v1.0 — asl manba)</a>
          </div>
          <div className={card}>
            <h2 className="mb-2 font-semibold text-emerald-900">Vazifalari</h2>
            <ul className="list-inside list-disc space-y-1 text-sm">{a.responsibilities.map((r) => <li key={r}>{r}</li>)}</ul>
          </div>
        </div>
      </div>
    </div>
  );
}
