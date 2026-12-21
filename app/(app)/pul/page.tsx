import Link from "next/link";
import { one } from "@/lib/one";
import { createClient } from "@/lib/supabase/server";
import { requirePerm } from "@/lib/session";
import { can } from "@/lib/permissions";
import { formatPhone, formatSum } from "@/lib/leads";
import { formatDateTime, KIND_LABEL, METHOD_LABEL, tashkentToday, type PaymentKind, type PaymentMethod } from "@/lib/money";
import { ORDER_STATUS, type OrderStatus } from "@/lib/orders";
import { isIsoDate, periodBounds } from "@/lib/period";
import { ExpenseForm } from "./ExpenseForm";

type Search = { tab?: string; dan?: string; gacha?: string; test?: string; sahifa?: string };
const PAGE_SIZE = 100;
type CashTotalsRpc = {
  count: number; received: number; refunds: number; out: number; net: number;
  by_method: Record<string, { in: number; out: number }>;
};

export default async function MoneyPage({ searchParams }: { searchParams: Promise<Search> }) {
  const { member } = await requirePerm("money.view");
  const companyId = member.company_id;
  const sp = await searchParams;
  const canCost = can(member, "costs.view");
  const tab = sp.tab === "qarzdorlar" || (sp.tab === "zavodlar" && canCost) ? sp.tab : "kassa";
  const supabase = await createClient();

  const tabs = [
    { key: "kassa", label: "Kassa" },
    { key: "qarzdorlar", label: "Qarzdorlar" },
    ...(canCost ? [{ key: "zavodlar", label: "Zavodlarga qarz" }] : []),
  ];

  // Bo'limlar oddiy async funksiya sifatida chaqiriladi (komponent emas) — bitta so'rovda bitta marta
  const content =
    tab === "kassa"
      ? await Cashbook({ sp, canCost, canEdit: can(member, "money.edit") })
      : tab === "qarzdorlar"
        ? await Debtors()
        : await FactoryDebts();

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Pul</h1>
      <div className="flex gap-2">
        {tabs.map((t) => (
          <Link
            key={t.key}
            href={`/pul?tab=${t.key}`}
            className={`rounded-full px-3 py-1 text-sm ${t.key === tab ? "bg-ink text-white" : "border border-slate-300 bg-white"}`}
          >
            {t.label}
          </Link>
        ))}
      </div>

      {content}
    </div>
  );

  async function Cashbook({ sp, canCost, canEdit }: { sp: Search; canCost: boolean; canEdit: boolean }) {
    const from = isIsoDate(sp.dan) ? sp.dan : `${tashkentToday().slice(0, 8)}01`;
    const to = isIsoDate(sp.gacha) && sp.gacha >= from ? sp.gacha : tashkentToday();
    const showTest = sp.test === "1";
    const page = Math.max(1, Number.parseInt(sp.sahifa ?? "1", 10) || 1);
    const { fromIso, toIsoExclusive } = periodBounds(from, to);

    // Jami summalar — bazada, limitsiz (QA P0-03). Ro'yxat sahifalanadi, lekin jamiga ta'sir qilmaydi.
    const [{ data: totals, error: totalsError }, { data: rows, error, count }] = await Promise.all([
      supabase.rpc("cash_totals", { p_company: companyId, p_from: from, p_to: to, p_test: showTest }),
      supabase
        .from("payments")
        .select("id, order_id, direction, kind, amount, method, paid_at, note, author:members!created_by(full_name), order:orders(number)", { count: "exact" })
        .is("voided_at", null)
        .eq("is_test", showTest)
        .gte("paid_at", fromIso)
        .lt("paid_at", toIsoExclusive)
        .order("paid_at", { ascending: false })
        .order("id", { ascending: false })
        .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1),
    ]);

    const sign = (r: { direction: string; kind: string }) => (r.direction === "out" || r.kind === "refund" ? -1 : 1);
    const t = (totals ?? null) as CashTotalsRpc | null;
    const inTotal = t ? t.received - t.refunds : 0;
    const outTotal = t?.out ?? 0;
    const byMethod = Object.entries(t?.by_method ?? {});
    const pages = Math.max(1, Math.ceil((count ?? 0) / PAGE_SIZE));
    const qs = (p: Record<string, string | number | undefined>) =>
      "/pul?" + new URLSearchParams(Object.entries({ tab: "kassa", dan: from, gacha: to, test: showTest ? "1" : undefined, ...p })
        .filter(([, v]) => v !== undefined).map(([k, v]) => [k, String(v)])).toString();

    return (
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <form className="card flex flex-wrap items-end gap-2" action="/pul">
            <input type="hidden" name="tab" value="kassa" />
            <label className="text-sm">
              <span className="text-xs text-slate-500">Dan</span>
              <input type="date" name="dan" defaultValue={from} className="input" />
            </label>
            <label className="text-sm">
              <span className="text-xs text-slate-500">Gacha</span>
              <input type="date" name="gacha" defaultValue={to} className="input" />
            </label>
            <label className="flex items-center gap-1 text-sm">
              <input type="checkbox" name="test" value="1" defaultChecked={showTest} />
              <span>🧪 TEST to&apos;lovlar</span>
            </label>
            <button className="btn-ghost">Ko&apos;rsatish</button>
          </form>

          {showTest && (
            <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
              🧪 Faqat TEST (sintetik) to&apos;lovlar ko&apos;rsatilmoqda — ular real hisobotlar va kassaga kirmaydi.
            </p>
          )}

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="card">
              <div className="text-xs text-slate-500">Kirim{t && t.refunds > 0 && ` (qaytarish −${formatSum(t.refunds)} hisobga olingan)`}</div>
              <div className="text-xl font-bold text-emerald-700">{formatSum(inTotal)}</div>
            </div>
            <div className="card">
              <div className="text-xs text-slate-500">Chiqim{!canCost && " (sizga ko'rinadigan)"}</div>
              <div className="text-xl font-bold text-rose-700">{formatSum(outTotal)}</div>
            </div>
            <div className="card">
              <div className="text-xs text-slate-500">Farq</div>
              <div className="text-xl font-bold">{formatSum(t?.net ?? 0)}</div>
            </div>
          </div>
          {totalsError && <p className="text-sm text-red-600">Jami summalarni hisoblab bo&apos;lmadi: {totalsError.message}</p>}

          <div className="card text-sm">
            <h2 className="mb-2 font-semibold">Usul bo&apos;yicha</h2>
            {byMethod.map(([m, v]) => (
              <p key={m} className="flex justify-between py-0.5">
                <span>{METHOD_LABEL[m as PaymentMethod] ?? m}</span>
                <span>
                  <span className="text-emerald-700">+{formatSum(v.in)}</span>
                  {v.out > 0 && <span className="ml-3 text-rose-700">−{formatSum(v.out)}</span>}
                </span>
              </p>
            ))}
            {!byMethod.length && <p className="text-slate-500">Bu davrda to&apos;lov yo&apos;q.</p>}
          </div>

          <p className="text-xs text-slate-500">
            {t?.count ?? count ?? 0} ta to&apos;lov · ro&apos;yxat {page}/{pages} sahifa ({PAGE_SIZE} tadan)
          </p>
          {error && <p className="text-sm text-red-600">{error.message}</p>}
          <div className="card overflow-x-auto p-0">
            <table className="w-full text-sm">
              <tbody className="divide-y divide-slate-100">
                {rows?.map((r) => {
                  const order = one<{ number: string }>(r.order);
                  return (
                    <tr key={r.id}>
                      <td className="px-4 py-2 text-slate-500">{formatDateTime(r.paid_at)}</td>
                      <td className="px-4 py-2">
                        {KIND_LABEL[r.kind as PaymentKind]}
                        {order && (
                          <> · <Link href={`/buyurtmalar/${r.order_id}`} className="text-brand-600 hover:underline">{order.number}</Link></>
                        )}
                        {r.note && <div className="text-xs text-slate-500">{r.note}</div>}
                      </td>
                      <td className="px-4 py-2 text-slate-500">{METHOD_LABEL[r.method as PaymentMethod]}</td>
                      <td className="px-4 py-2 text-slate-500">{one<{ full_name: string }>(r.author)?.full_name}</td>
                      <td className={`px-4 py-2 text-right font-medium ${sign(r) > 0 ? "text-emerald-700" : "text-rose-700"}`}>
                        {sign(r) > 0 ? "+" : "−"}{formatSum(r.amount)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {pages > 1 && (
            <nav className="flex items-center justify-between text-sm">
              {page > 1 ? <Link className="btn-ghost" href={qs({ sahifa: page - 1 })}>← Oldingi</Link> : <span />}
              <span className="text-slate-500">{page} / {pages}</span>
              {page < pages ? <Link className="btn-ghost" href={qs({ sahifa: page + 1 })}>Keyingi →</Link> : <span />}
            </nav>
          )}
        </div>

        {canEdit && canCost && (
          <aside className="card h-fit space-y-2">
            <h2 className="font-semibold">Xarajat qo&apos;shish</h2>
            <p className="text-xs text-slate-500">Buyurtmaga bog&apos;liq to&apos;lovlar buyurtma kartasidan kiritiladi.</p>
            <ExpenseForm />
          </aside>
        )}
      </div>
    );
  }

  async function Debtors() {
    const { data: rows, error } = await supabase
      .from("debtors")
      .select("order_id, number, status, revenue, paid_by_customer, customer_debt, customer_name, customer_phone, last_paid_at")
      .order("customer_debt", { ascending: false });
    const total = rows?.reduce((a, r) => a + r.customer_debt, 0) ?? 0;

    return (
      <div className="space-y-3">
        <div className="card">
          <div className="text-xs text-slate-500">Mijozlarning umumiy qarzi</div>
          <div className="text-2xl font-bold text-rose-700">{formatSum(total)}</div>
          <p className="text-xs text-slate-500">Hali topshirilmagan buyurtmalarning qoldig&apos;i ham kiradi.</p>
        </div>
        {error && <p className="text-sm text-red-600">{error.message}</p>}
        <div className="card overflow-x-auto p-0">
          <table className="w-full text-sm">
            <thead className="border-b border-slate-200 text-left text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Mijoz</th>
                <th className="px-4 py-3">Buyurtma</th>
                <th className="px-4 py-3 text-right">Summa</th>
                <th className="px-4 py-3 text-right">To&apos;langan</th>
                <th className="px-4 py-3 text-right">Qarz</th>
                <th className="px-4 py-3">Oxirgi to&apos;lov</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows?.map((r) => {
                const delivered = r.status === "delivered";
                return (
                  <tr key={r.order_id} className={delivered ? "bg-rose-50/50" : ""}>
                    <td className="px-4 py-2">
                      <div className="font-medium">{r.customer_name}</div>
                      <a href={`tel:${r.customer_phone}`} className="text-xs text-brand-600">{formatPhone(r.customer_phone)}</a>
                    </td>
                    <td className="px-4 py-2">
                      <Link href={`/buyurtmalar/${r.order_id}`} className="text-brand-600 hover:underline">{r.number}</Link>
                      <div className="text-xs text-slate-500">{ORDER_STATUS[r.status as OrderStatus].label}</div>
                    </td>
                    <td className="px-4 py-2 text-right">{formatSum(r.revenue)}</td>
                    <td className="px-4 py-2 text-right">{formatSum(r.paid_by_customer)}</td>
                    <td className={`px-4 py-2 text-right font-semibold ${delivered ? "text-rose-700" : ""}`}>{formatSum(r.customer_debt)}</td>
                    <td className="px-4 py-2 text-slate-500">{r.last_paid_at ? formatDateTime(r.last_paid_at) : "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!rows?.length && <p className="p-4 text-sm text-slate-500">Qarzdor yo&apos;q.</p>}
        </div>
        <p className="text-xs text-slate-500">Qizil qatorlar — mebel topshirilgan, lekin pul to&apos;liq olinmagan.</p>
      </div>
    );
  }

  async function FactoryDebts() {
    const { data: rows } = await supabase
      .from("order_finance")
      .select("order_id, number, status, cost_total, paid_to_factory, factory_debt")
      .not("status", "in", "(draft,cancelled)");
    const { data: orders } = await supabase.from("orders").select("id, factory:factories(id, name)").not("factory_id", "is", null);
    type Group = { name: string; debt: number; orders: { id: string; number: string; debt: number }[] };
    const factoryOf = new Map<string, { id: string; name: string } | null>(
      (orders ?? []).map((o) => [o.id as string, one<{ id: string; name: string }>(o.factory)]),
    );

    const groups = new Map<string, Group>();
    let missing = 0;
    rows?.forEach((r) => {
      if (r.cost_total == null) {
        if (factoryOf.get(r.order_id)) missing++;
        return;
      }
      const f = factoryOf.get(r.order_id);
      if (!f || r.factory_debt <= 0) return;
      const g: Group = groups.get(f.id) ?? { name: f.name, debt: 0, orders: [] };
      g.debt += r.factory_debt;
      g.orders.push({ id: r.order_id, number: r.number, debt: r.factory_debt });
      groups.set(f.id, g);
    });
    const list = [...groups.values()].sort((a, b) => b.debt - a.debt);

    return (
      <div className="space-y-3">
        {missing > 0 && (
          <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
            {missing} ta buyurtmada zavod narxi kiritilmagan — ular hisobga kirmadi.
          </p>
        )}
        {list.map((g) => (
          <section key={g.name} className="card space-y-2">
            <div className="flex justify-between">
              <h2 className="font-semibold">{g.name}</h2>
              <span className="font-bold text-rose-700">{formatSum(g.debt)}</span>
            </div>
            <ul className="space-y-1 text-sm">
              {g.orders.map((o) => (
                <li key={o.id} className="flex justify-between">
                  <Link href={`/buyurtmalar/${o.id}`} className="text-brand-600 hover:underline">{o.number}</Link>
                  <span>{formatSum(o.debt)}</span>
                </li>
              ))}
            </ul>
          </section>
        ))}
        {!list.length && <div className="card text-sm text-slate-500">Zavodlarga qarz yo&apos;q.</div>}
      </div>
    );
  }
}
