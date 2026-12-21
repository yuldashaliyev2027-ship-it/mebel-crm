import Link from "next/link";
import { requirePerm } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { SOURCE_LABEL, type LeadSource } from "@/lib/leads";
import { ORDER_STATUS, type OrderStatus } from "@/lib/orders";
import { AreaChart, Columns, Donut, HBars, PALETTE, Ring, compact } from "./charts";
import { saveTarget } from "./actions";
import { PeriodPanel } from "./period-panel";
import { formatNumber } from "@/lib/format";

type Data = {
  today: string;
  money: boolean;
  costs: boolean;
  target: number | null;
  kpi: {
    revenue: number | null; revenue_prev: number | null;
    sales: number; sales_prev: number;
    orders: number; orders_prev: number;
    leads: number; leads_prev: number;
    won: number; won_prev: number;
    active: number;
    debt: number | null;
    profit: number | null; profit_prev: number | null;
    profit_missing?: number | null; expenses?: number | null; net_profit?: number | null;
    pipeline_profit?: number | null; cost_missing_orders?: number | null;
    advance_unconfirmed?: number | null; advance_unconfirmed_n?: number | null;
  };
  monthly: { m: string; revenue: number | null; sales: number; leads: number; won: number }[];
  sources: { source: LeadSource; total: number; won: number }[];
  statuses: Partial<Record<OrderStatus, number>>;
  categories: { category: string; rev: number; qty: number }[];
  products: { title: string; qty: number; rev: number }[];
  managers: { name: string; orders: number; sales: number }[];
  factories: { name: string; active: number; late: number }[];
  alerts: {
    overdue: number; due_soon: number; factory_late: number; calls_today: number;
    unassigned: number; debtors: number | null; deliveries_today: number;
    factory_after_deadline?: number; no_deadline?: number;
  };
};

const MONTHS = ["Yan", "Fev", "Mar", "Apr", "May", "Iyn", "Iyl", "Avg", "Sen", "Okt", "Noy", "Dek"];
const MONTHS_FULL = ["Yanvar", "Fevral", "Mart", "Aprel", "May", "Iyun", "Iyul", "Avgust", "Sentyabr", "Oktyabr", "Noyabr", "Dekabr"];
const SOURCE_COLOR: Record<string, string> = {
  instagram: "#e1306c", facebook: "#3b82f6", telegram: "#38bdf8", tiktok: "#f8fafc",
  youtube: "#ef4444", zayd_market: "#d4af37", phone: "#22c55e", referral: "#eab308", other: "#64748b",
};
const STATUS_ORDER: OrderStatus[] = ["confirmed", "advance_paid", "sent_to_factory", "in_production", "quality_check", "ready", "delivering", "installing", "delivered"];

const fmt = (n: number) => formatNumber(n);

function delta(cur: number | null, prev: number | null) {
  if (cur === null || prev === null) return null;
  if (prev === 0) return cur > 0 ? { text: "yangi", up: true } : null;
  const p = ((cur - prev) / prev) * 100;
  return { text: `${p > 0 ? "+" : ""}${p.toFixed(1)}%`, up: p >= 0 };
}

function Panel({ title, right, children, className = "" }: {
  title: string; right?: React.ReactNode; children: React.ReactNode; className?: string;
}) {
  return (
    <section className={`min-w-0 rounded-xl border border-slate-800 bg-[#0f172a] p-4 ${className}`}>
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-xs font-bold uppercase tracking-wide text-white">{title}</h2>
        {right && <div className="text-[11px] text-slate-400">{right}</div>}
      </div>
      {children}
    </section>
  );
}

function Kpi({ label, value, sub, d, ring }: {
  label: string; value: string; sub?: string;
  d?: { text: string; up: boolean } | null;
  ring?: { pct: number; color: string; label: string };
}) {
  return (
    <div className="flex min-w-0 items-center gap-3 rounded-xl border border-slate-800 bg-[#0f172a] p-3">
      {ring && <Ring {...ring} />}
      <div className="min-w-0">
        <p className="truncate text-[10px] font-semibold uppercase tracking-wide text-slate-400">{label}</p>
        <p className="truncate text-lg font-bold text-white">{value}</p>
        <p className="truncate text-[10px]">
          {d && <span className={d.up ? "text-emerald-400" : "text-rose-400"}>{d.up ? "▲" : "▼"} {d.text} </span>}
          {sub && <span className="text-slate-500">{sub}</span>}
        </p>
      </div>
    </div>
  );
}

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ davr?: string; dan?: string; gacha?: string }> }) {
  const sp = await searchParams;
  const { company, member } = await requirePerm("reports.view");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("dashboard_data", { p_company: company.id });

  if (error || !data) {
    return <p className="rounded-lg bg-rose-50 p-4 text-sm text-rose-800">Dashboard yuklanmadi: {error?.message}</p>;
  }
  const d = data as Data;
  const k = d.kpi;

  const now = new Date(d.today + "T00:00:00");
  const dayOfMonth = now.getDate();
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const monthName = MONTHS_FULL[now.getMonth()];

  const mainCur = d.money ? (k.revenue ?? 0) : k.sales;
  const forecast = dayOfMonth > 0 ? (mainCur / dayOfMonth) * daysInMonth : 0;
  const targetPct = d.target ? mainCur / d.target : 0;
  const conv = k.leads ? (k.won / k.leads) * 100 : 0;
  const convPrev = k.leads_prev ? (k.won_prev / k.leads_prev) * 100 : 0;
  const avgCheck = k.orders ? k.sales / k.orders : 0;

  const statusParts = STATUS_ORDER.map((s, i) => ({
    label: ORDER_STATUS[s].label, value: d.statuses[s] ?? 0, color: PALETTE[i % PALETTE.length],
  })).filter((p) => p.value > 0);
  const activeTotal = statusParts.reduce((a, p) => a + p.value, 0);

  const catTotal = d.categories.reduce((a, c) => a + c.rev, 0);
  const sourceTotal = d.sources.reduce((a, s) => a + s.total, 0);
  const bestSource = [...d.sources].sort((a, b) => b.won - a.won || b.total - a.total)[0];
  const trend = d.monthly.map((m) => (d.money ? (m.revenue ?? 0) : m.sales));
  const trendLabels = d.monthly.map((m) => MONTHS[Number(m.m.slice(5, 7)) - 1]);
  const last6 = d.monthly.slice(-6).map((m) => ({ label: MONTHS[Number(m.m.slice(5, 7)) - 1], a: m.leads, b: m.won }));

  const a = d.alerts;
  const alerts = [
    a.overdue > 0 && { tone: "rose", text: `${a.overdue} ta buyurtma muddati o'tgan`, href: "/buyurtmalar" },
    a.factory_late > 0 && { tone: "rose", text: `${a.factory_late} ta buyurtma zavodda kechikyapti`, href: "/ishlab-chiqarish" },
    (a.factory_after_deadline ?? 0) > 0 && { tone: "rose", text: `${a.factory_after_deadline} ta buyurtmada zavod muddati mijozga va'da qilingan sanadan kech`, href: "/buyurtmalar" },
    a.due_soon > 0 && { tone: "amber", text: `${a.due_soon} ta buyurtma muddatiga 3 kun qoldi`, href: "/buyurtmalar" },
    (a.no_deadline ?? 0) > 0 && { tone: "amber", text: `${a.no_deadline} ta faol buyurtmada mijoz muddati kiritilmagan`, href: "/buyurtmalar" },
    (k.cost_missing_orders ?? 0) > 0 && { tone: "amber", text: `${k.cost_missing_orders} ta buyurtmada tannarx kiritilmagan — foyda hisoblanmaydi`, href: "/buyurtmalar" },
    (k.advance_unconfirmed_n ?? 0) > 0 && { tone: "amber", text: `${k.advance_unconfirmed_n} ta buyurtmada avans kassada tasdiqlanmagan (${compact(k.advance_unconfirmed ?? 0)} so'm)`, href: "/buyurtmalar" },
    a.unassigned > 0 && { tone: "amber", text: `${a.unassigned} ta yangi lidga mas'ul biriktirilmagan`, href: "/lidlar" },
    a.calls_today > 0 && { tone: "sky", text: `Bugun ${a.calls_today} ta mijozga qo'ng'iroq qilish kerak`, href: "/lidlar" },
    a.deliveries_today > 0 && { tone: "sky", text: `Bugun ${a.deliveries_today} ta yetkazish rejada`, href: "/yetkazish" },
    a.debtors && a.debtors > 0 && { tone: "amber", text: `${a.debtors} ta topshirilgan buyurtmada qarz bor`, href: "/pul" },
  ].filter(Boolean) as { tone: string; text: string; href: string }[];
  const toneCls: Record<string, string> = {
    rose: "border-rose-500/40 bg-rose-500/10 text-rose-200",
    amber: "border-amber-500/40 bg-amber-500/10 text-amber-200",
    sky: "border-sky-500/40 bg-sky-500/10 text-sky-200",
  };

  return (
    <div className="-m-4 min-h-[calc(100vh-3.5rem)] min-w-0 space-y-4 bg-[#0a0f1c] p-4 text-slate-200 md:-m-6 md:min-h-screen md:p-6">
      {/* Sarlavha */}
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="break-words text-lg font-extrabold uppercase tracking-wide text-white md:text-xl">Savdo va marketing dashboard</h1>
          <p className="text-xs text-slate-400">
            {company.name} · {monthName} {now.getFullYear()} · {dayOfMonth}/{daysInMonth} kun
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {member.role === "owner" && (
            <form action={saveTarget} className="flex items-center gap-2 rounded-lg border border-slate-800 bg-[#0f172a] px-3 py-1.5">
              <label htmlFor="target" className="text-[11px] text-slate-400">Oylik reja</label>
              <input
                id="target" name="target" inputMode="numeric" defaultValue={d.target ? fmt(d.target) : ""}
                placeholder="masalan 300 000 000"
                className="w-32 min-w-0 bg-transparent text-sm font-semibold text-white outline-none placeholder:text-slate-600"
              />
              <button className="rounded bg-orange-500 px-2 py-1 text-xs font-semibold text-white hover:bg-orange-600">Saqlash</button>
            </form>
          )}
          <Link href="/hisobot" className="rounded-lg bg-orange-500 px-3 py-2 text-xs font-semibold text-white hover:bg-orange-600">
            Batafsil hisobot
          </Link>
        </div>
      </header>

      <PeriodPanel companyId={company.id} money={d.money} sp={sp} />

      {/* KPI qatori */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7">
        <Kpi
          label={d.money ? "Tushum (oy)" : "Sotuv (oy)"}
          value={`${compact(mainCur)}`}
          d={d.money ? delta(k.revenue, k.revenue_prev) : delta(k.sales, k.sales_prev)}
          sub={d.target ? `reja ${compact(d.target)}` : "o'tgan oyga nisbatan"}
          ring={d.target ? { pct: targetPct, color: "#f97316", label: `${Math.round(targetPct * 100)}%` } : undefined}
        />
        <Kpi label="Buyurtmalar summasi" value={compact(k.sales)} d={delta(k.sales, k.sales_prev)} sub="shu oy" />
        <Kpi
          label="Buyurtmalar" value={String(k.orders)} d={delta(k.orders, k.orders_prev)} sub={`faol: ${k.active}`}
          ring={{ pct: k.orders_prev ? Math.min(1, k.orders / Math.max(k.orders_prev, 1)) : k.orders ? 1 : 0, color: "#3b82f6", label: String(k.orders) }}
        />
        <Kpi label="Yangi lidlar" value={String(k.leads)} d={delta(k.leads, k.leads_prev)} sub="shu oy" />
        <Kpi
          label="Konversiya" value={`${conv.toFixed(1)}%`}
          d={k.leads_prev ? { text: `${(conv - convPrev) >= 0 ? "+" : ""}${(conv - convPrev).toFixed(1)} p.p.`, up: conv >= convPrev } : null}
          sub={`${k.won} ta yutildi`}
          ring={{ pct: conv / 100, color: "#22c55e", label: `${Math.round(conv)}%` }}
        />
        <Kpi label="O'rtacha chek" value={compact(avgCheck)} sub="so'm" />
        {k.profit !== null ? (
          <Kpi
            label="Yalpi foyda (oy)" value={compact(k.profit)} d={delta(k.profit, k.profit_prev)}
            sub={(k.profit_missing ?? 0) > 0 ? `⚠ ${k.profit_missing} ta buyurtmada tannarx yo'q` : "topshirilgan buyurtmalar"}
          />
        ) : k.debt !== null ? (
          <Kpi label="Mijozlar qarzi" value={compact(k.debt)} sub="so'm" />
        ) : (
          <Kpi label="Faol buyurtmalar" value={String(k.active)} />
        )}
      </div>

      {(k.profit !== null || k.expenses != null || k.advance_unconfirmed != null) && (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {k.profit !== null && (
            <Kpi
              label="Sof foyda (oy)"
              value={k.net_profit != null ? compact(k.net_profit) : "Ishonchsiz"}
              sub={k.net_profit != null ? "yalpi foyda − xarajatlar" : "tannarx to'liq kiritilmagan"}
            />
          )}
          {k.expenses != null && <Kpi label="Xarajatlar (oy)" value={compact(k.expenses)} sub="buyurtmaga bog'lanmagan" />}
          {k.pipeline_profit != null && (
            <Kpi label="Kutilayotgan foyda" value={compact(k.pipeline_profit)} sub="ishdagi buyurtmalar (tannarxi borlari)" />
          )}
          {k.advance_unconfirmed != null && (
            <Kpi
              label="Tasdiqlanmagan avans" value={compact(k.advance_unconfirmed)}
              sub={(k.advance_unconfirmed_n ?? 0) > 0 ? `${k.advance_unconfirmed_n} ta buyurtma — kassaga kirmagan` : "hammasi tasdiqlangan"}
            />
          )}
        </div>
      )}

      {/* 2-qator */}
      <div className="grid gap-4 lg:grid-cols-3">
        <Panel title="Lid manbalari" right="oxirgi 90 kun">
          {d.sources.length ? (
            <HBars
              rows={d.sources.map((s) => ({
                label: SOURCE_LABEL[s.source] ?? s.source,
                value: s.total,
                extra: s.won ? `· ${s.won}✓` : undefined,
                color: SOURCE_COLOR[s.source] ?? "#64748b",
              }))}
            />
          ) : (
            <Empty text="Hali lid yo'q" />
          )}
          {sourceTotal > 0 && <p className="mt-3 text-[11px] text-slate-500">Jami {sourceTotal} ta lid · ✓ — buyurtmaga aylangan</p>}
        </Panel>

        <Panel title="Buyurtmalar holati" right="hozir">
          {activeTotal ? (
            <div className="flex flex-wrap items-center gap-4">
              <Donut parts={statusParts} center={String(activeTotal)} sub="buyurtma" />
              <ul className="min-w-0 space-y-1.5 text-xs">
                {statusParts.map((p) => (
                  <li key={p.label} className="flex items-center gap-2">
                    <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: p.color }} />
                    <span className="truncate text-slate-300">{p.label}</span>
                    <span className="ml-auto pl-2 font-semibold text-white">{Math.round((p.value / activeTotal) * 100)}%</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <Empty text="Hali buyurtma yo'q" />
          )}
        </Panel>

        <Panel
          title="Lidlar va yutilganlar"
          right={
            <span className="flex items-center gap-2">
              <span className="inline-block h-2 w-2 rounded-sm bg-blue-500" />lid
              <span className="inline-block h-2 w-2 rounded-sm bg-orange-500" />yutildi
            </span>
          }
        >
          <Columns data={last6} />
        </Panel>
      </div>

      {/* 3-qator */}
      <div className="grid gap-4 xl:grid-cols-[1.1fr_1.2fr_0.8fr]">
        <Panel title="Top mahsulotlar" right="oxirgi 90 kun">
          {d.products.length ? (
            <div className="-mx-1 overflow-x-auto px-1">
            <table className="w-full min-w-[300px] text-xs">
              <thead>
                <tr className="text-left text-[10px] uppercase text-slate-500">
                  <th className="pb-2 font-semibold">Mahsulot</th>
                  <th className="pb-2 text-right font-semibold">Soni</th>
                  <th className="pb-2 text-right font-semibold">Summa</th>
                  <th className="pb-2 text-right font-semibold">Ulush</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {d.products.map((p, i) => (
                  <tr key={p.title}>
                    <td className="py-2">
                      <span className="mr-2 inline-block h-2 w-2 rounded-full" style={{ background: PALETTE[i % PALETTE.length] }} />
                      <span className="break-words text-slate-200">{p.title}</span>
                    </td>
                    <td className="py-2 text-right text-slate-300">{p.qty}</td>
                    <td className="py-2 text-right font-semibold text-white">{compact(p.rev)}</td>
                    <td className="py-2 text-right text-slate-400">{catTotal ? ((p.rev / catTotal) * 100).toFixed(1) : 0}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          ) : (
            <Empty text="Buyurtmalar kiritilgach chiqadi" />
          )}
          {d.categories.length > 0 && (
            <div className="mt-4">
              <p className="mb-2 text-[10px] uppercase text-slate-500">Kategoriyalar</p>
              <div className="flex h-3 overflow-hidden rounded-full bg-slate-800">
                {d.categories.map((c, i) => (
                  <span key={c.category} title={`${c.category}: ${compact(c.rev)}`}
                    style={{ width: `${(c.rev / Math.max(catTotal, 1)) * 100}%`, background: PALETTE[i % PALETTE.length] }} />
                ))}
              </div>
              <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[10px] text-slate-400">
                {d.categories.map((c, i) => (
                  <span key={c.category} className="flex items-center gap-1">
                    <span className="h-2 w-2 rounded-full" style={{ background: PALETTE[i % PALETTE.length] }} />
                    {c.category} {Math.round((c.rev / Math.max(catTotal, 1)) * 100)}%
                  </span>
                ))}
              </div>
            </div>
          )}
        </Panel>

        <Panel
          title={d.money ? "12 oylik tushum" : "12 oylik sotuv"}
          right={<span className="rounded bg-emerald-500/15 px-2 py-0.5 font-semibold text-emerald-300">
            O&apos;rtacha: {compact(trend.reduce((x, y) => x + y, 0) / Math.max(1, trend.filter(Boolean).length || 1))}/oy
          </span>}
        >
          <AreaChart points={trend} labels={trendLabels} />
        </Panel>

        <Panel title="Diqqat talab">
          {alerts.length ? (
            <ul className="space-y-2">
              {alerts.map((x) => (
                <li key={x.text}>
                  <Link href={x.href} className={`block rounded-lg border px-3 py-2 text-xs hover:brightness-125 ${toneCls[x.tone]}`}>
                    {x.text} →
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
              ✓ Hammasi joyida — kechikkan ish yo&apos;q
            </p>
          )}
          {d.managers.length > 0 && (
            <div className="mt-4">
              <p className="mb-2 text-[10px] uppercase text-slate-500">Sotuvchilar (shu oy)</p>
              <ul className="space-y-1.5 text-xs">
                {d.managers.slice(0, 5).map((m, i) => (
                  <li key={m.name} className="flex items-center gap-2">
                    <span className="w-4 text-slate-500">{i + 1}.</span>
                    <span className="truncate text-slate-200">{m.name}</span>
                    <span className="ml-auto text-slate-400">{m.orders} ta</span>
                    <span className="w-16 text-right font-semibold text-white">{compact(m.sales)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Panel>
      </div>

      {/* Pastki qator */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <BottomTile icon="◎" title="Oy prognozi" value={compact(forecast)}
          sub={d.target ? (forecast >= d.target ? "✓ reja bajariladi" : `rejadan ${compact(d.target - forecast)} kam`) : "joriy sur'at bo'yicha"}
          good={!d.target || forecast >= d.target} />
        <BottomTile icon="★" title="Top mahsulot" value={d.products[0]?.title ?? "—"}
          sub={d.products[0] ? `${d.products[0].qty} ta · ${compact(d.products[0].rev)}` : "ma'lumot yo'q"} />
        <BottomTile icon="↗" title="Eng yaxshi manba" value={bestSource ? (SOURCE_LABEL[bestSource.source] ?? bestSource.source) : "—"}
          sub={bestSource ? `${bestSource.total} lid · ${bestSource.won} ta buyurtma` : "ma'lumot yo'q"} />
        <BottomTile icon="♛" title="Eng yaxshi sotuvchi" value={d.managers[0]?.name ?? "—"}
          sub={d.managers[0] ? `${d.managers[0].orders} ta · ${compact(d.managers[0].sales)}` : "ma'lumot yo'q"} />
        <BottomTile icon="⚙" title="Zavodlar yuklamasi" value={`${d.factories.reduce((x, f) => x + f.active, 0)} ta buyurtma`}
          sub={d.factories.length ? d.factories.slice(0, 2).map((f) => `${f.name}: ${f.active}${f.late ? ` (${f.late} kech)` : ""}`).join(" · ") : "zavodda buyurtma yo'q"}
          good={!d.factories.some((f) => f.late)} />
      </div>

      <p className="text-[10px] text-slate-600">
        Ma&apos;lumot real vaqtda · taqqoslash o&apos;tgan oyning shu kunigacha bo&apos;lgan davri bilan
        {!d.money && " · pul ko'rsatkichlari ruxsatingiz yo'qligi uchun yashirilgan"}
      </p>
    </div>
  );
}

function Empty({ text }: { text: string }) {
  return <p className="py-8 text-center text-xs text-slate-500">{text}</p>;
}

function BottomTile({ icon, title, value, sub, good }: { icon: string; title: string; value: string; sub: string; good?: boolean }) {
  return (
    <div className="flex min-w-0 items-center gap-3 rounded-xl border border-slate-800 bg-[#0f172a] p-3">
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-slate-700 text-lg text-orange-400">{icon}</span>
      <div className="min-w-0">
        <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">{title}</p>
        <p className="truncate text-sm font-bold text-white">{value}</p>
        <p className={`truncate text-[10px] ${good === false ? "text-amber-400" : "text-emerald-400"}`}>{sub}</p>
      </div>
    </div>
  );
}
