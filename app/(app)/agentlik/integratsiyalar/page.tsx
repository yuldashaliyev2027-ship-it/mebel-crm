import Link from "next/link";
import { requirePerm } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { deploymentGuard } from "@/lib/deploy-guard";
import { integrationRows, type IntegrationState } from "@/lib/agency/integrations";
import { realProviderStatus, PROPOSED_MONTHLY_USD } from "@/lib/agency/providers";
import { AgencyHeader, card } from "../_ui";

export const dynamic = "force-dynamic";

const badge: Record<IntegrationState, string> = { on: "bg-emerald-100 text-emerald-800", off: "bg-stone-200 text-stone-700", partial: "bg-amber-100 text-amber-800", blocked: "bg-sky-100 text-sky-800" };
const label: Record<IntegrationState, string> = { on: "Ulangan", off: "Ulanmagan", partial: "Qisman", blocked: "Bu muhitda bloklangan" };
const usd = (n: unknown) => "$" + (Number(n) || 0).toFixed(4);

export default async function Integrations() {
  const { company } = await requirePerm("team.manage");
  const guard = deploymentGuard(process.env);
  const rows = integrationRows(process.env, { externalActionsAllowed: guard.externalActionsAllowed });
  const ai = realProviderStatus(process.env, guard.externalActionsAllowed);
  const supabase = await createClient();
  const monthStart = new Date(Date.parse(new Date(Date.now() + 5 * 3_600_000).toISOString().slice(0, 8) + "01T00:00:00+05:00")).toISOString();
  const weekAgo = new Date(Date.now() - 7 * 86_400_000).toISOString();
  const [usage, errs, open] = await Promise.all([
    supabase.rpc("ai_usage_summary", { p_company: company.id, p_from: monthStart }),
    supabase.from("ai_errors").select("id", { count: "exact", head: true }).eq("company_id", company.id).gte("created_at", weekAgo),
    supabase.from("ai_errors").select("id", { count: "exact", head: true }).eq("company_id", company.id).eq("resolved", false),
  ]);
  const u = (usage.data ?? {}) as Record<string, number>;
  const limit = ai.monthlyUsd > 0 ? ai.monthlyUsd : 0;
  const spent = Number(u.paid_real_usd ?? 0) + Number(u.paid_test_usd ?? 0);
  const groups = [...new Set(rows.map((r) => r.group))];

  return (
    <div className="mx-auto max-w-4xl">
      <AgencyHeader active="/agentlik/integratsiyalar" title="Integratsiyalar markazi" sub="Holat env nomlari bo'yicha — kalit qiymatlari hech qachon ko'rsatilmaydi. Ulanmagan narsa ulangandek ko'rsatilmaydi." />

      <div className="mb-5 grid gap-4 md:grid-cols-2">
        <section className={card} data-testid="ai-cost">
          <h2 className="mb-2 font-semibold text-emerald-900">AI xarajat nazorati (shu oy)</h2>
          <dl className="grid grid-cols-2 gap-y-1 text-sm">
            <dt className="text-stone-500">Provider holati</dt><dd className="break-all font-medium">{ai.state}</dd>
            <dt className="text-stone-500">Oylik limit</dt><dd className="font-medium">{limit ? `$${limit}` : `o'rnatilmagan (taklif: $${PROPOSED_MONTHLY_USD})`}</dd>
            <dt className="text-stone-500">Haqiqiy sarf (real)</dt><dd>{usd(u.paid_real_usd)}</dd>
            <dt className="text-stone-500">Haqiqiy sarf (TEST)</dt><dd>{usd(u.paid_test_usd)}</dd>
            <dt className="text-stone-500">Sintetik (mock, pul emas)</dt><dd className="text-stone-500">{usd(u.synthetic_usd)}</dd>
            <dt className="text-stone-500">Chaqiruvlar</dt><dd>{Number(u.calls ?? 0)}</dd>
          </dl>
          {limit > 0 && (
            <div className="mt-3 h-2 overflow-hidden rounded bg-stone-100" aria-label="Limitdan foydalanish">
              <div className="h-full bg-emerald-600" style={{ width: `${Math.min(100, (spent / limit) * 100)}%` }} />
            </div>
          )}
          <p className="mt-2 text-xs text-stone-500">Limitga yetganda yangi pullik chaqiruv bloklanadi (server darajasida). Pullik AI Boss tasdig&apos;isiz yoqilmaydi.</p>
          {usage.error && <p className="mt-1 text-xs text-rose-700">Xarajat ma&apos;lumoti yuklanmadi: {usage.error.message}</p>}
        </section>
        <section className={card} data-testid="error-monitor">
          <h2 className="mb-2 font-semibold text-emerald-900">Xatolar monitoringi</h2>
          <dl className="grid grid-cols-2 gap-y-1 text-sm">
            <dt className="text-stone-500">Oxirgi 7 kun</dt><dd className="font-medium">{errs.count ?? "—"}</dd>
            <dt className="text-stone-500">Hal qilinmagan</dt><dd className={`font-medium ${(open.count ?? 0) > 0 ? "text-rose-700" : ""}`}>{open.count ?? "—"}</dd>
            <dt className="text-stone-500">Muhit</dt><dd>{guard.env} · {guard.mode}</dd>
            <dt className="text-stone-500">Tashqi amallar</dt><dd>{guard.externalActionsAllowed ? "ruxsat (Boss tasdig'i bilan)" : "bloklangan"}</dd>
          </dl>
          <Link href="/agentlik/jurnal" className="mt-3 inline-block text-sm text-emerald-800 hover:underline">Xatolar va audit jurnali →</Link>
        </section>
      </div>

      {groups.map((g) => (
        <section key={g} className="mb-4">
          <h2 className="mb-2 text-xs font-bold uppercase tracking-wide text-stone-500">{g}</h2>
          <div className={card + " !p-0"}>
            <ul className="divide-y divide-stone-100">
              {rows.filter((r) => r.group === g).map((r) => (
                <li key={r.id} className="flex flex-wrap items-start justify-between gap-3 p-4" data-integration={r.id} data-state={r.state}>
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold">{r.name}</div>
                    <div className="break-words text-sm text-stone-600">{r.note}</div>
                    {r.vars.length > 0 && <div className="mt-1 break-words font-mono text-[11px] text-stone-400">{r.vars.join(" · ")}</div>}
                    {r.boss && r.state !== "on" && <div className="mt-1 text-xs text-orange-800">🔐 Boss: {r.boss}</div>}
                  </div>
                  <span className={`whitespace-nowrap rounded-md px-2 py-0.5 text-xs font-semibold ${badge[r.state]}`}>{label[r.state]}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>
      ))}
    </div>
  );
}
