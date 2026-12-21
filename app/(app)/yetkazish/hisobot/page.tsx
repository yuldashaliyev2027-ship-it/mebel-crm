import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { requirePerm } from "@/lib/session";
import { formatSum } from "@/lib/format";
import { tashkentToday } from "@/lib/money";

type Row = { name: string; planned: number; delivered: number; failed: number; on_time: number; cost: number };
type Report = {
  totals: { planned: number; delivered: number; failed: number; on_time: number; cost: number; install: number };
  by_driver: Row[];
  by_vehicle: { name: string; is_own: boolean | null; trips: number; cost: number }[];
};
const isDate = (s?: string) => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s);
const pct = (a: number, b: number) => (b ? `${Math.round((a * 100) / b)}%` : "—");

export default async function LogisticsReportPage({ searchParams }: { searchParams: Promise<{ dan?: string; gacha?: string }> }) {
  const { company } = await requirePerm("deliveries.view_all");
  const sp = await searchParams;
  const today = tashkentToday();
  const from = isDate(sp.dan) ? sp.dan! : `${today.slice(0, 8)}01`;
  const to = isDate(sp.gacha) ? sp.gacha! : today;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("logistics_report", { p_company: company.id, p_from: from, p_to: to });
  const r = data as Report | null;

  return (
    <div className="max-w-4xl space-y-4">
      <div>
        <Link href="/yetkazish" className="text-sm text-slate-500 hover:text-brand-600">← Yetkazish</Link>
        <h1 className="text-2xl font-bold">Logistika hisoboti</h1>
      </div>
      <form className="card flex flex-wrap items-end gap-2">
        <label className="text-sm">
          <span className="text-xs text-slate-500">Dan</span>
          <input type="date" name="dan" defaultValue={from} className="input" />
        </label>
        <label className="text-sm">
          <span className="text-xs text-slate-500">Gacha</span>
          <input type="date" name="gacha" defaultValue={to} className="input" />
        </label>
        <button className="btn-ghost">Ko&apos;rsatish</button>
      </form>
      {error && <p className="text-sm text-red-600">{error.message}</p>}
      {r && (
        <>
          <div className="grid gap-3 sm:grid-cols-4">
            <div className="card"><div className="text-xs text-slate-500">Rejalangan</div><div className="text-xl font-bold">{r.totals.planned}</div></div>
            <div className="card"><div className="text-xs text-slate-500">Topshirildi</div><div className="text-xl font-bold text-emerald-700">{r.totals.delivered}</div><div className="text-xs text-slate-500">vaqtida {pct(r.totals.on_time, r.totals.delivered)}</div></div>
            <div className="card"><div className="text-xs text-slate-500">Topshirilmadi</div><div className={`text-xl font-bold ${r.totals.failed ? "text-rose-700" : ""}`}>{r.totals.failed}</div></div>
            <div className="card"><div className="text-xs text-slate-500">Yetkazish xarajati</div><div className="text-xl font-bold">{formatSum(r.totals.cost)}</div><div className="text-xs text-slate-500">{r.totals.delivered ? `o'rtacha ${formatSum(Math.round(r.totals.cost / Math.max(r.totals.planned, 1)))}` : ""}</div></div>
          </div>
          <section className="card overflow-x-auto p-0">
            <h2 className="border-b border-slate-100 px-4 py-2 font-semibold">Haydovchilar</h2>
            <table className="w-full text-sm">
              <thead className="text-left text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-2">Haydovchi</th>
                  <th className="px-4 py-2 text-right">Reja</th>
                  <th className="px-4 py-2 text-right">Topshirdi</th>
                  <th className="px-4 py-2 text-right">Vaqtida</th>
                  <th className="px-4 py-2 text-right">Muvaffaqiyatsiz</th>
                  <th className="px-4 py-2 text-right">Xarajat</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {r.by_driver.map((d) => (
                  <tr key={d.name}>
                    <td className="px-4 py-2">{d.name}</td>
                    <td className="px-4 py-2 text-right">{d.planned}</td>
                    <td className="px-4 py-2 text-right">{d.delivered}</td>
                    <td className="px-4 py-2 text-right">{pct(d.on_time, d.delivered)}</td>
                    <td className={`px-4 py-2 text-right ${d.failed ? "text-rose-700" : ""}`}>{d.failed}</td>
                    <td className="px-4 py-2 text-right">{formatSum(d.cost)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!r.by_driver.length && <p className="p-4 text-sm text-slate-500">Bu davrda yetkazish yo&apos;q.</p>}
          </section>
          <section className="card overflow-x-auto p-0">
            <h2 className="border-b border-slate-100 px-4 py-2 font-semibold">Transport</h2>
            <table className="w-full text-sm">
              <tbody className="divide-y divide-slate-100">
                {r.by_vehicle.map((v) => (
                  <tr key={v.name}>
                    <td className="px-4 py-2">{v.name}{v.is_own === false && <span className="text-xs text-slate-500"> · yollanadi</span>}</td>
                    <td className="px-4 py-2 text-right">{v.trips} ta reys</td>
                    <td className="px-4 py-2 text-right">{formatSum(v.cost)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
          <p className="text-xs text-slate-500">Vaqtida — rejalangan kuni topshirilgan. O&apos;rnatish talab qilinganlar: {r.totals.install} ta.</p>
        </>
      )}
    </div>
  );
}
