import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { requirePerm } from "@/lib/session";
import { AGENT_BY_CODE } from "@/lib/agency/agents";
import { AgencyHeader, StatusBadge, card, fmtDate } from "../_ui";

export const dynamic = "force-dynamic";

type T = { id: string; code: string; title: string; agent_code: string; status: string; is_test: boolean; parent_id: string | null;
  created_at: string; input: Record<string, unknown> | null; output: Record<string, unknown> | null };

const list = (o: Record<string, unknown> | null | undefined) =>
  Array.isArray(o?.deliverables) ? (o!.deliverables as unknown[]).filter((x): x is string => typeof x === "string") : [];

/** Marketing kampaniyalari va kontent kalendari — faqat o'qish (sahifa bazaga yozmaydi). */
export default async function Campaigns({ searchParams }: { searchParams: Promise<{ test?: string }> }) {
  const { company } = await requirePerm("team.manage");
  const sp = await searchParams;
  const showTest = sp.test === "1";
  const supabase = await createClient();
  const { data: parents } = await supabase.from("ai_tasks")
    .select("id, code, title, agent_code, status, is_test, parent_id, created_at, input, output")
    .eq("company_id", company.id).is("parent_id", null).eq("is_test", showTest)
    .in("input->>kind", ["campaign", "smm", "content"])
    .order("created_at", { ascending: false }).limit(10);
  const ps = (parents ?? []) as T[];
  const { data: children } = ps.length
    ? await supabase.from("ai_tasks").select("id, code, title, agent_code, status, is_test, parent_id, created_at, input, output")
        .in("parent_id", ps.map((p) => p.id)).order("created_at")
    : { data: [] };
  const kids = (children ?? []) as T[];

  return (
    <div className="mx-auto max-w-6xl">
      <AgencyHeader active="/agentlik/kampaniyalar" title="Kampaniyalar va kontent kalendari" sub="CEO rejasi → agentlar natijasi → Boss tasdig'i. Nashr va reklama — faqat tasdiqdan keyin, alohida amal." />
      <div className="mb-4 flex gap-2 text-sm">
        <Link href="/agentlik/kampaniyalar" className={`rounded-lg px-3 py-1.5 ${!showTest ? "bg-emerald-800 text-white" : "bg-stone-100"}`}>Real</Link>
        <Link href="/agentlik/kampaniyalar?test=1" className={`rounded-lg px-3 py-1.5 ${showTest ? "bg-yellow-300 text-yellow-950" : "bg-stone-100"}`}>🧪 Test</Link>
      </div>
      {ps.length === 0 && <div className={card + " text-sm text-stone-500"}>Hali kampaniya yo&apos;q. CEO markazida &quot;To&apos;liq marketing kampaniya&quot; turini tanlang.</div>}
      <div className="space-y-5">
        {ps.map((p) => {
          const steps = kids.filter((k) => k.parent_id === p.id);
          const smm = steps.find((k) => k.agent_code === "SMM");
          const days = list(smm?.output).filter((d) => /^\d+-kun/.test(d));
          const synthetic = steps.some((k) => k.output?.synthetic === true);
          return (
            <section key={p.id} className={card}>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <Link href={`/agentlik/vazifa/${p.code}`} className="font-mono text-xs text-stone-500 hover:underline">{p.code}</Link>
                  <h2 className="text-lg font-semibold text-emerald-900">{String((p.input?.plan as { goal?: string } | undefined)?.goal ?? p.title)}</h2>
                  <div className="text-xs text-stone-500">{fmtDate(p.created_at)}{p.is_test ? " · TEST" : ""}</div>
                </div>
                <div className="flex items-center gap-2">
                  {synthetic && <span className="rounded bg-yellow-100 px-2 py-0.5 text-xs font-semibold text-yellow-900">🧪 SINTETIK (mock) natijalar</span>}
                  <StatusBadge s={p.status} />
                </div>
              </div>
              <div className="grid gap-5 lg:grid-cols-2">
                <div>
                  <h3 className="mb-2 text-sm font-semibold text-stone-700">Bosqichlar</h3>
                  <ol className="space-y-1.5 text-sm">
                    {steps.map((k) => (
                      <li key={k.id}>
                        <Link href={`/agentlik/vazifa/${k.code}`} className="flex items-center justify-between gap-2 rounded-lg border border-stone-100 px-2 py-1.5 hover:bg-stone-50">
                          <span><b>{AGENT_BY_CODE[k.agent_code as keyof typeof AGENT_BY_CODE]?.name ?? k.agent_code}</b> <span className="text-stone-500">— {k.title}</span></span>
                          <StatusBadge s={k.status} />
                        </Link>
                      </li>
                    ))}
                  </ol>
                </div>
                <div>
                  <h3 className="mb-2 text-sm font-semibold text-stone-700">Kontent kalendari (SMM, 7 kun)</h3>
                  {days.length === 0 ? (
                    <p className="text-sm text-stone-500">{smm ? `SMM bosqichi: ${smm.status === "BACKLOG" ? "Copywriter matni Boss tasdig'ini kutmoqda" : smm.status}` : "Bu rejada SMM bosqichi yo'q"}</p>
                  ) : (
                    <ul className="grid gap-1.5 sm:grid-cols-2">
                      {days.map((d) => {
                        const [day, ...rest] = d.split(":");
                        return (
                          <li key={d} className="rounded-lg border border-stone-200 p-2 text-sm">
                            <div className="text-xs font-semibold text-emerald-800">{day}</div>
                            <div>{rest.join(":").trim()}</div>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                  <p className="mt-2 text-xs text-stone-500">Hech bir post avtomatik nashr etilmaydi — Instagram/Telegram integratsiyasi ulanmagan, nashr Boss tasdig&apos;i bilan alohida amal.</p>
                </div>
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
