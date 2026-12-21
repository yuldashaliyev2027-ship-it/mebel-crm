import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { requirePerm } from "@/lib/session";
import { AgencyHeader, card, fmtDate } from "../_ui";

export const dynamic = "force-dynamic";

export default async function AgencyLog() {
  const { company } = await requirePerm("team.manage");
  const supabase = await createClient();
  const [errs, audit] = await Promise.all([
    supabase.from("ai_errors").select("id, task_id, agent_code, severity, message, created_at").eq("company_id", company.id).order("created_at", { ascending: false }).limit(100),
    supabase.from("ai_audit_log").select("id, task_id, actor, action, details, created_at").eq("company_id", company.id).order("created_at", { ascending: false }).limit(200),
  ]);
  const ids = [...new Set([...(errs.data ?? []), ...(audit.data ?? [])].map((r) => r.task_id).filter(Boolean))] as string[];
  const { data: codes } = ids.length ? await supabase.from("ai_tasks").select("id, code").in("id", ids) : { data: [] };
  const codeOf = new Map((codes ?? []).map((c) => [c.id, c.code]));
  const TaskLink = ({ id }: { id: string | null }) => (id && codeOf.get(id) ? <Link className="font-mono text-emerald-800 hover:underline" href={`/agentlik/vazifa/${codeOf.get(id)}`}>{codeOf.get(id)}</Link> : <span className="text-stone-400">—</span>);

  return (
    <div className="mx-auto max-w-6xl">
      <AgencyHeader active="/agentlik/jurnal" title="Xatolar va audit jurnali" sub="Audit jurnali o'zgarmas: yozuvni tahrirlab ham, o'chirib ham bo'lmaydi (baza darajasida)" />
      <div className="grid gap-5 lg:grid-cols-2">
        <div className={card}>
          <h2 className="mb-3 font-semibold text-rose-800">Xatolar ({errs.data?.length ?? 0})</h2>
          {(errs.data ?? []).length === 0 && <p className="text-sm text-stone-500">Xato yo&apos;q.</p>}
          <ul className="space-y-2 text-xs">
            {(errs.data ?? []).map((e) => (
              <li key={e.id} className="rounded-lg bg-rose-50 p-2">
                <div className="flex justify-between"><span><b>{e.severity}</b> · {e.agent_code ?? "—"} · <TaskLink id={e.task_id} /></span><span className="text-stone-400">{fmtDate(e.created_at)}</span></div>
                <div className="mt-1 break-words">{e.message}</div>
              </li>
            ))}
          </ul>
        </div>
        <div className={card}>
          <h2 className="mb-3 font-semibold text-emerald-900">Audit ({audit.data?.length ?? 0})</h2>
          <table className="w-full text-xs">
            <tbody>
              {(audit.data ?? []).map((a) => (
                <tr key={a.id} className="border-b border-stone-100 align-top">
                  <td className="whitespace-nowrap py-1 pr-2 text-stone-400">{fmtDate(a.created_at)}</td>
                  <td className="py-1 pr-2 font-semibold">{a.action}</td>
                  <td className="py-1 pr-2">{a.actor}</td>
                  <td className="py-1"><TaskLink id={a.task_id} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
