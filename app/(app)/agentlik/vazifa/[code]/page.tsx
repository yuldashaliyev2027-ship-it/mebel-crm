import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requirePerm } from "@/lib/session";
import { AGENT_BY_CODE } from "@/lib/agency/agents";
import { classifyPayload } from "@/lib/agency/payload";
import { approveTaskAction, cancelTaskAction, rejectTaskAction, retryTaskAction } from "../../actions";
import { AgencyHeader, Flash, StatusBadge, btnGreen, card, fmtDate } from "../../_ui";

export const dynamic = "force-dynamic";

function Output({ value, status, errorLog }: { value: unknown; status: string; errorLog: string | null }) {
  const p = classifyPayload(value, status, errorLog);
  const raw = value != null && (
    <details>
      <summary className="cursor-pointer text-xs text-stone-500">To&apos;liq JSON</summary>
      <pre className="mt-2 max-h-[600px] overflow-auto rounded-lg bg-stone-50 p-3 text-xs">{JSON.stringify(value, null, 2)}</pre>
    </details>
  );
  switch (p.kind) {
    case "empty":
      return <p className="text-sm text-stone-500">Natija hali yo&apos;q.</p>;
    case "blocked":
      return <p className="text-sm text-stone-700">⛔ Bloklangan: {p.reason}</p>;
    case "error":
      return <p className="text-sm text-rose-700">Xato: {p.message}</p>;
    case "text":
      return <p className="whitespace-pre-wrap text-sm">{p.text}</p>;
    case "prompt_package":
      return (
        <div className="space-y-3">
          {p.summary && <p className="whitespace-pre-wrap text-sm">{p.summary}</p>}
          <div className="text-xs font-semibold text-stone-600">
            Tayyor prompt paketi — AI provider ishlamadi{p.providerState ? ` (${p.providerState})` : ""}. Bu agent natijasi EMAS; uni qo&apos;lda AI&apos;ga berish mumkin.
          </div>
          <div>
            <div className="mb-1 text-xs text-stone-500">System</div>
            <pre className="max-h-64 overflow-auto whitespace-pre-wrap rounded-lg bg-stone-900 p-3 text-xs text-stone-100">{p.pkg.system}</pre>
          </div>
          <div>
            <div className="mb-1 text-xs text-stone-500">User</div>
            <pre className="max-h-64 overflow-auto whitespace-pre-wrap rounded-lg bg-stone-900 p-3 text-xs text-stone-100">{p.pkg.user}</pre>
          </div>
          {p.pkg.instruction_doc && <a className="text-xs text-emerald-800 hover:underline" href={p.pkg.instruction_doc} target="_blank" rel="noreferrer">📄 Instruktsiya</a>}
          {raw}
        </div>
      );
    case "report":
      return (
        <div className="space-y-3">
          {p.synthetic && <div className="rounded-md bg-yellow-100 px-3 py-1 text-xs font-semibold text-yellow-900">🧪 SINTETIK (mock) natija — haqiqiy AI yozmagan, faqat sinov uchun</div>}
          <p className="whitespace-pre-wrap text-sm">{p.summary}</p>
          {raw}
        </div>
      );
    default:
      return (
        <div className="space-y-2">
          <p className="text-sm text-amber-800">Natija formati tanilmadi — xom holda ko&apos;rsatilmoqda.</p>
          <pre className="max-h-96 overflow-auto rounded-lg bg-stone-50 p-3 text-xs">{p.raw}</pre>
        </div>
      );
  }
}

export default async function TaskPage({ params, searchParams }: { params: Promise<{ code: string }>; searchParams: Promise<{ xabar?: string }> }) {
  const { company, member } = await requirePerm("team.manage");
  const { code } = await params;
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: t } = await supabase.from("ai_tasks").select("*").eq("company_id", company.id).eq("code", code).maybeSingle();
  if (!t) notFound();
  const [kids, parent, audit, errs] = await Promise.all([
    supabase.from("ai_tasks").select("id, code, title, agent_code, status").eq("parent_id", t.id).order("created_at"),
    t.parent_id ? supabase.from("ai_tasks").select("code, title").eq("id", t.parent_id).maybeSingle() : Promise.resolve({ data: null }),
    supabase.from("ai_audit_log").select("id, action, actor, details, created_at").eq("task_id", t.id).order("created_at", { ascending: false }).limit(50),
    supabase.from("ai_errors").select("id, message, severity, created_at").eq("task_id", t.id).order("created_at", { ascending: false }).limit(20),
  ]);
  const agent = AGENT_BY_CODE[t.agent_code as keyof typeof AGENT_BY_CODE];
  const isOwner = member.role === "owner";

  return (
    <div className="mx-auto max-w-5xl">
      <AgencyHeader active="/agentlik/vazifalar" title={t.code} sub={t.title} />
      <Flash msg={sp.xabar} />
      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <div className={card}>
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <StatusBadge s={t.status} />
              <span className="text-sm text-stone-600">{agent?.name ?? t.agent_code}</span>
              <span className="text-sm text-stone-400">· {t.priority}</span>
              {t.is_test && <span className="rounded bg-yellow-100 px-2 text-xs text-yellow-800">TEST</span>}
            </div>
            {t.description && <p className="mb-3 text-sm text-stone-700">{t.description}</p>}
            {t.kpi && <p className="text-xs text-stone-500">KPI: {t.kpi}</p>}
            {parent.data && <p className="mt-2 text-xs">Ota topshiriq: <Link className="text-emerald-800 hover:underline" href={`/agentlik/vazifa/${parent.data.code}`}>{parent.data.code}</Link></p>}
          </div>

          {t.status === "APPROVAL" && (
            <div className="rounded-xl border border-orange-300 bg-orange-50 p-5">
              <h2 className="mb-2 font-semibold">🔐 Boss qarori kerak</h2>
              <p className="mb-3 text-sm text-stone-600">Tasdiqlash natijani &quot;Bajarildi&quot; qiladi. Tashqi platformaga avtomatik chiqarilmaydi — nashr alohida amal.</p>
              {isOwner ? (
                <form action={approveTaskAction} className="space-y-2">
                  <input type="hidden" name="id" value={t.id} />
                  <input type="hidden" name="code" value={t.code} />
                  <input name="note" placeholder="Izoh (rad etsangiz — nima o'zgarsin)" className="input w-full" />
                  <div className="flex gap-2">
                    <button formAction={approveTaskAction} className={btnGreen}>✅ Tasdiqlash</button>
                    <button formAction={rejectTaskAction} className="btn-ghost">↩️ Rad etish</button>
                  </div>
                </form>
              ) : <p className="text-sm">Faqat kompaniya egasi tasdiqlaydi.</p>}
            </div>
          )}

          {(t.status === "FAILED" || t.status === "BLOCKED") && (
            <form action={retryTaskAction} className="rounded-xl border border-stone-300 bg-stone-50 p-4">
              <input type="hidden" name="id" value={t.id} />
              <input type="hidden" name="code" value={t.code} />
              <p className="mb-2 text-sm">{t.error_log ?? "Topshiriq to'xtagan."}</p>
              <button className="btn-ghost text-sm">🔁 Qayta navbatga qo&apos;yish</button>
            </form>
          )}

          {["BACKLOG", "READY", "REVIEW", "APPROVAL", "BLOCKED", "FAILED"].includes(t.status) && (
            <form action={cancelTaskAction} className="flex justify-end">
              <input type="hidden" name="id" value={t.id} />
              <input type="hidden" name="code" value={t.code} />
              <button className="btn-ghost text-xs text-stone-500">✖ Bekor qilish</button>
            </form>
          )}
          <div className={card}>
            <h2 className="mb-3 font-semibold text-emerald-900">Natija</h2>
            <Output value={t.output} status={t.status} errorLog={t.error_log} />
          </div>
          <div className={card}>
            <h2 className="mb-3 font-semibold text-emerald-900">Kirish ma&apos;lumoti</h2>
            <pre className="max-h-80 overflow-auto rounded-lg bg-stone-50 p-3 text-xs">{JSON.stringify(t.input, null, 2)}</pre>
          </div>
        </div>

        <div className="space-y-5">
          {(kids.data ?? []).length > 0 && (
            <div className={card}>
              <h2 className="mb-2 font-semibold text-emerald-900">Bosqichlar</h2>
              <ol className="space-y-2 text-sm">
                {(kids.data ?? []).map((k) => (
                  <li key={k.id}><Link href={`/agentlik/vazifa/${k.code}`} className="flex items-center justify-between gap-2 hover:underline"><span>{k.agent_code}: {k.title}</span><StatusBadge s={k.status} /></Link></li>
                ))}
              </ol>
            </div>
          )}
          <div className={card + " text-xs text-stone-600"}>
            <div>Yaratilgan: {fmtDate(t.created_at)} ({t.created_by})</div>
            <div>Yangilangan: {fmtDate(t.updated_at)}</div>
            <div>Urinishlar: {t.attempts}/{t.max_attempts}</div>
            <div>Tasdiq: {t.approval_required ? t.approval_status : "kerak emas"}</div>
            {t.approval_note && <div>Boss izohi: {t.approval_note}</div>}
          </div>
          {(errs.data ?? []).length > 0 && (
            <div className={card}>
              <h2 className="mb-2 font-semibold text-rose-800">Xatolar</h2>
              <ul className="space-y-1 text-xs">{(errs.data ?? []).map((e) => <li key={e.id}>[{e.severity}] {fmtDate(e.created_at)} — {e.message}</li>)}</ul>
            </div>
          )}
          <div className={card}>
            <h2 className="mb-2 font-semibold text-emerald-900">Audit</h2>
            <ul className="space-y-1 text-xs">
              {(audit.data ?? []).map((a) => <li key={a.id}><span className="text-stone-400">{fmtDate(a.created_at)}</span> <b>{a.action}</b> · {a.actor}</li>)}
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
