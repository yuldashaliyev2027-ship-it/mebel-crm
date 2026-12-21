import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { PERIODS, PERIOD_LABEL, addDays, namedPeriod } from "@/lib/period";
import { formatNumber } from "@/lib/format";

type Cash = { received: number; refunds: number; out: number; net: number };
type M = { leads: number; won: number; orders: number; orders_value: number; cash: Cash };

const fmt = (n: number) => formatNumber(Math.round(n));
function delta(cur: number, prev: number) {
  if (!prev) return cur ? "yangi" : "—";
  const p = ((cur - prev) / Math.abs(prev)) * 100;
  return `${p >= 0 ? "▲" : "▼"} ${Math.abs(p).toFixed(0)}%`;
}
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 86_400_000);

/** Davr filtri: bugun / kecha / 7 kun / 30 kun / shu oy / o'tgan oy / yil / oraliq. Faqat REAL ma'lumot (yagona SQL agregatlar). */
export async function PeriodPanel({ companyId, money, sp }: { companyId: string; money: boolean; sp: { davr?: string; dan?: string; gacha?: string } }) {
  const p = namedPeriod(sp.davr, undefined, { from: sp.dan, to: sp.gacha });
  const len = daysBetween(p.from, p.to);
  const prevTo = addDays(p.from, -1);
  const prevFrom = addDays(prevTo, -len);
  const supabase = await createClient();
  const [cur, prev] = await Promise.all([
    supabase.rpc("crm_period_metrics", { p_company: companyId, p_from: p.from, p_to: p.to, p_test: false }),
    supabase.rpc("crm_period_metrics", { p_company: companyId, p_from: prevFrom, p_to: prevTo, p_test: false }),
  ]);
  const err = cur.error ?? prev.error;
  const c = cur.data as M | null, q = prev.data as M | null;
  const tiles: [string, number, number][] = c && q ? [
    ["Lidlar", c.leads, q.leads],
    ["Sotuvga aylangan", c.won, q.won],
    ["Buyurtmalar", c.orders, q.orders],
    ["Buyurtmalar summasi", c.orders_value, q.orders_value],
    ...(money ? ([["Kassaga tushum", c.cash.received, q.cash.received], ["Kassa sof", c.cash.net, q.cash.net]] as [string, number, number][]) : []),
  ] : [];
  return (
    <section className="min-w-0 rounded-xl border border-slate-800 bg-[#0f172a] p-4" data-testid="period-panel">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <h2 className="mr-2 text-xs font-bold uppercase tracking-wide text-white">Davr: {p.label}</h2>
        <span className="text-[11px] text-slate-400">{p.from} – {p.to} · taqqoslash: {prevFrom} – {prevTo}</span>
      </div>
      <nav className="mb-3 flex gap-1 overflow-x-auto pb-1 text-xs" aria-label="Davr">
        {PERIODS.filter((k) => k !== "custom").map((k) => (
          <Link key={k} href={`/dashboard?davr=${k}`} className={`whitespace-nowrap rounded-md px-2.5 py-1 ${p.key === k ? "bg-orange-500 font-semibold text-white" : "bg-slate-800 text-slate-300 hover:bg-slate-700"}`}>{PERIOD_LABEL[k]}</Link>
        ))}
      </nav>
      <form className="mb-3 flex flex-wrap items-end gap-2 text-xs" action="/dashboard">
        <input type="hidden" name="davr" value="custom" />
        <label className="text-slate-400">Dan<input type="date" name="dan" defaultValue={p.key === "custom" ? p.from : ""} required className="ml-1 rounded border border-slate-700 bg-slate-900 px-2 py-1 text-white" /></label>
        <label className="text-slate-400">Gacha<input type="date" name="gacha" defaultValue={p.key === "custom" ? p.to : ""} required className="ml-1 rounded border border-slate-700 bg-slate-900 px-2 py-1 text-white" /></label>
        <button className="rounded bg-slate-700 px-3 py-1 font-semibold text-white hover:bg-slate-600">Ko&apos;rsatish</button>
      </form>
      {err ? (
        <p className="rounded-lg bg-rose-500/10 px-3 py-2 text-xs text-rose-200">Davr ko&apos;rsatkichlari yuklanmadi: {err.message}</p>
      ) : (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
          {tiles.map(([label, a, b]) => (
            <div key={label} className="min-w-0 rounded-lg border border-slate-800 bg-slate-900/60 p-3">
              <div className="truncate text-[11px] text-slate-400">{label}</div>
              <div className="truncate text-lg font-bold text-white">{fmt(a)}</div>
              <div className="text-[11px] text-slate-500">{delta(a, b)} <span className="text-slate-600">(oldin {fmt(b)})</span></div>
            </div>
          ))}
        </div>
      )}
      <p className="mt-2 text-[11px] text-slate-500">Faqat REAL yozuvlar (TEST kirmaydi). Konversiya: {c && c.leads ? ((c.won / c.leads) * 100).toFixed(1) + "%" : "N/A"}.</p>
    </section>
  );
}
