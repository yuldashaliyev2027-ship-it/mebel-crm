import { validDay } from "@/lib/finance";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { requirePerm } from "@/lib/session";
import { formatSum, SOURCE_LABEL, STAGES, type LeadSource, type LeadStage } from "@/lib/leads";
import { tashkentToday } from "@/lib/money";

type Report = {
  leads_by_source: { source: LeadSource; total: number; won: number; lost: number }[];
  lost_reasons: { reason: string; count: number }[];
  funnel?: Partial<Record<LeadStage, number>>;
  sales_team?: { name: string; leads: number; converted: number; lost: number; responded: number; median_response_min: number | null }[];
  managers: { name: string; orders: number; confirmed: number; revenue: number }[];
  cash: { in: number; out: number };
  delivered: { count: number; revenue: number; profit: number | null; missing_cost: number };
  factories: { name: string; done: number; avg_days: number | null; on_time: number }[];
};

const MONTHS = ["Yanvar", "Fevral", "Mart", "Aprel", "May", "Iyun", "Iyul", "Avgust", "Sentyabr", "Oktyabr", "Noyabr", "Dekabr"];
const pct = (a: number, b: number) => (b > 0 ? `${Math.round((a / b) * 100)}%` : "—");
const formatMinutes = (m: number) =>
  m < 60 ? `${m} daq` : m < 1440 ? `${Math.floor(m / 60)} soat ${m % 60} daq` : `${Math.round(m / 1440)} kun`;

function shiftMonth(ym: string, delta: number): string {
  const [y, m] = ym.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return d.toISOString().slice(0, 7);
}

export default async function ReportPage({ searchParams }: { searchParams: Promise<{ oy?: string }> }) {
  const { company } = await requirePerm("reports.view");
  const { oy } = await searchParams;
  const current = tashkentToday().slice(0, 7);
  const month = typeof oy === "string" && validDay(`${oy}-01`) ? oy : current;
  const supabase = await createClient();

  const { data, error } = await supabase.rpc("report_month", { p_company: company.id, p_month: `${month}-01` });
  const r = data as Report | null;
  const [y, m] = month.split("-").map(Number);

  const leadsTotal = r?.leads_by_source.reduce((a, x) => a + x.total, 0) ?? 0;
  const leadsWon = r?.leads_by_source.reduce((a, x) => a + x.won, 0) ?? 0;

  return (
    <div className="max-w-5xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Hisobot: {MONTHS[m - 1]} {y}</h1>
        <div className="flex gap-2">
          <Link href={`/hisobot?oy=${shiftMonth(month, -1)}`} className="btn-ghost py-1">← Oldingi oy</Link>
          {month < current && <Link href={`/hisobot?oy=${shiftMonth(month, 1)}`} className="btn-ghost py-1">Keyingi oy →</Link>}
        </div>
      </div>

      {error && <p className="text-sm text-red-600">{error.message}</p>}

      {r && (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Tile label="Kassaga kirim" value={formatSum(r.cash.in)} tone="text-emerald-700" />
            <Tile label="Chiqim" value={formatSum(r.cash.out)} tone="text-rose-700" />
            <Tile label={`Topshirildi: ${r.delivered.count} ta`} value={formatSum(r.delivered.revenue)} />
            <Tile
              label="Topshirilganlardan yalpi foyda"
              value={r.delivered.missing_cost === 0 && r.delivered.profit != null ? formatSum(r.delivered.profit) : "—"}
              tone="text-emerald-700"
              hint={r.delivered.missing_cost > 0 ? `${r.delivered.missing_cost} ta buyurtmada tannarx yo'q` : undefined}
            />
          </div>

          <Section title={`Lidlar: ${leadsTotal} ta, sotuvga aylandi ${pct(leadsWon, leadsTotal)}`}>
            <Table
              head={["Manba", "Lidlar", "Yutildi", "Yo'qotildi", "Konversiya"]}
              rows={r.leads_by_source.map((x) => [SOURCE_LABEL[x.source] ?? x.source, x.total, x.won, x.lost, pct(x.won, x.total)])}
              empty="Bu oyda lid yo'q"
            />
            <p className="mt-2 text-xs text-slate-500">Qaysi manbaga reklama pulini ko&apos;proq tikish kerakligini shu jadval ko&apos;rsatadi.</p>
          </Section>

          {r.funnel && leadsTotal > 0 && (
            <Section title="Voronka: shu oyda kelgan lidlar hozir qaysi bosqichda">
              <div className="space-y-1.5">
                {STAGES.map((s) => {
                  const n = r.funnel?.[s.key] ?? 0;
                  return (
                    <div key={s.key} className="flex items-center gap-3 text-sm">
                      <span className="w-44 shrink-0 text-slate-600">{s.label}</span>
                      <div className="h-5 flex-1 rounded bg-slate-100">
                        <div className={`h-5 rounded ${s.dot}`} style={{ width: `${(n / leadsTotal) * 100}%` }} />
                      </div>
                      <span className="w-16 shrink-0 text-right tabular-nums">{n} · {pct(n, leadsTotal)}</span>
                    </div>
                  );
                })}
              </div>
            </Section>
          )}

          {r.sales_team && r.sales_team.length > 0 && (
            <Section title="Sotuvchilar samaradorligi">
              <Table
                head={["Sotuvchi", "Lidlar", "Sotuvga aylandi", "Konversiya", "Yo'qotildi", "Javob tezligi (mediana)"]}
                rows={r.sales_team.map((x) => [
                  x.name,
                  x.leads,
                  x.converted,
                  pct(x.converted, x.leads),
                  x.lost,
                  x.median_response_min == null ? "—" : formatMinutes(x.median_response_min),
                ])}
                empty="Ma'lumot yo'q"
              />
              <p className="mt-2 text-xs text-slate-500">
                Javob tezligi — lid kelgandan birinchi qo&apos;ng&apos;iroq, izoh yoki bosqich o&apos;zgarishigacha bo&apos;lgan vaqt.
              </p>
            </Section>
          )}

          <div className="grid gap-4 lg:grid-cols-2">
            <Section title="Nega sotuv yo'qoldi">
              <Table head={["Sabab", "Soni"]} rows={r.lost_reasons.map((x) => [x.reason, x.count])} empty="Yo'qotilgan lid yo'q" />
            </Section>
            <Section title="Menejerlar">
              <Table
                head={["Menejer", "Buyurtma", "Summa"]}
                rows={r.managers.map((x) => [x.name, x.confirmed, formatSum(x.revenue)])}
                empty="Bu oyda buyurtma yo'q"
              />
            </Section>
          </div>

          <Section title="Zavodlar: shu oyda tayyorlaganlari">
            <Table
              head={["Zavod", "Tayyorladi", "O'rtacha, kun", "Muddatida"]}
              rows={r.factories.map((x) => [x.name, x.done, x.avg_days ?? "—", pct(x.on_time, x.done)])}
              empty="Bu oyda tayyor bo'lgan buyurtma yo'q"
            />
            <p className="mt-2 text-xs text-slate-500">O&apos;rtacha kun — birinchi bosqichdan &quot;Tayyor&quot;gacha.</p>
          </Section>
        </>
      )}
    </div>
  );
}

function Tile({ label, value, tone, hint }: { label: string; value: string; tone?: string; hint?: string }) {
  return (
    <div className="card">
      <div className="text-xs text-slate-500">{label}</div>
      <div className={`mt-1 text-xl font-bold ${tone ?? ""}`}>{value}</div>
      {hint && <div className="mt-1 text-xs text-amber-700">{hint}</div>}
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="card">
      <h2 className="mb-3 font-semibold">{title}</h2>
      {children}
    </section>
  );
}

function Table({ head, rows, empty }: { head: string[]; rows: (string | number)[][]; empty: string }) {
  if (!rows.length) return <p className="text-sm text-slate-500">{empty}</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="text-left text-xs uppercase text-slate-500">
          <tr>
            {head.map((h, i) => (
              <th key={h} className={`py-2 ${i > 0 ? "text-right" : ""}`}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((row, i) => (
            <tr key={i}>
              {row.map((c, j) => (
                <td key={j} className={`py-2 ${j > 0 ? "text-right" : ""}`}>{c}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
