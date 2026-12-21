import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { requirePerm } from "@/lib/session";
import { runQueueAction } from "../actions";
import { AgencyHeader, Flash, STATUSES, STATUS_LABEL, card, fmtDate } from "../_ui";

export const dynamic = "force-dynamic";

export default async function TasksBoard({ searchParams }: { searchParams: Promise<{ xabar?: string; test?: string; agent?: string }> }) {
  const { company } = await requirePerm("team.manage");
  const sp = await searchParams;
  const supabase = await createClient();
  let q = supabase
    .from("ai_tasks")
    .select("id, code, title, agent_code, status, priority, attempts, is_test, updated_at, approval_required")
    .eq("company_id", company.id)
    .order("updated_at", { ascending: false })
    .limit(300);
  if (sp.test !== "1") q = q.eq("is_test", false);
  if (sp.agent) q = q.eq("agent_code", sp.agent);
  const { data: tasks } = await q;
  const by = new Map<string, NonNullable<typeof tasks>>();
  for (const s of STATUSES) by.set(s, []);
  for (const t of tasks ?? []) by.get(t.status)?.push(t);

  return (
    <div className="mx-auto max-w-[1400px]">
      <AgencyHeader active="/agentlik/vazifalar" title="Topshiriqlar" sub="Holatlar: Rejada → Tayyor → Bajarilmoqda → Sifat nazorati → Boss tasdig'i → Bajarildi" />
      <Flash msg={sp.xabar} />
      <div className="mb-4 flex flex-wrap items-center gap-2 text-sm">
        <form action={runQueueAction}><button className="btn-ghost">⚙️ Navbatni ishga tushirish</button></form>
        <Link className="btn-ghost" href={sp.test === "1" ? "/agentlik/vazifalar" : "/agentlik/vazifalar?test=1"}>
          {sp.test === "1" ? "Test topshiriqlarni yashirish" : "Test topshiriqlarni ham ko'rsatish"}
        </Link>
        {sp.agent && <Link className="btn-ghost" href="/agentlik/vazifalar">Filtr: {sp.agent} ✕</Link>}
      </div>
      <div className="flex gap-3 overflow-x-auto pb-4">
        {STATUSES.map((s) => (
          <div key={s} className="w-64 shrink-0 rounded-xl bg-stone-100 p-2">
            <div className="mb-2 flex items-center justify-between px-1 text-sm font-semibold">
              <span>{STATUS_LABEL[s]}</span>
              <span className="text-stone-500">{by.get(s)?.length ?? 0}</span>
            </div>
            <div className="space-y-2">
              {(by.get(s) ?? []).map((t) => (
                <Link key={t.id} href={`/agentlik/vazifa/${t.code}`} className={card + " block !p-3 text-sm hover:border-emerald-400"}>
                  <div className="flex justify-between font-mono text-[11px] text-stone-500">
                    <span>{t.code}</span>
                    <span className={t.priority === "P0" ? "font-bold text-rose-700" : ""}>{t.priority}</span>
                  </div>
                  <div className="mt-1 line-clamp-3">{t.title}</div>
                  <div className="mt-2 flex flex-wrap gap-2 text-[11px] text-stone-500">
                    <span className="rounded bg-emerald-50 px-1.5 text-emerald-800">{t.agent_code}</span>
                    {t.approval_required && <span>🔐</span>}
                    {t.is_test && <span className="rounded bg-yellow-100 px-1.5 text-yellow-800">TEST</span>}
                    {t.attempts > 0 && <span>urinish {t.attempts}</span>}
                    <span>{fmtDate(t.updated_at)}</span>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
