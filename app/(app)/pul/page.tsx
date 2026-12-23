import { cashPeriod, cashSummary, readAll, sign } from "@/lib/finance";
import Link from "next/link";
import { one } from "@/lib/one";
import { createClient } from "@/lib/supabase/server";
import { requirePerm } from "@/lib/session";
import { can } from "@/lib/permissions";
import { formatPhone, formatSum } from "@/lib/leads";
import { formatDateTime, KIND_LABEL, METHOD_LABEL, tashkentToday, type PaymentKind, type PaymentMethod } from "@/lib/money";
import { ORDER_STATUS, type OrderStatus } from "@/lib/orders";
import { ExpenseForm } from "./ExpenseForm";

type Search = { tab?: string; dan?: string; gacha?: string; sahifa?: string };

function Incomplete() {
  return <p role="alert" className="card text-sm text-rose-700">Ma’lumotlar to‘liq olinmadi. Hisobni ko‘rish uchun sahifani yangilang yoki davrni qisqartiring.</p>;
}

export default async function MoneyPage({ searchParams }: { searchParams: Promise<Search> }) {
  const { member, company } = await requirePerm("money.view");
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
    const from = sp.dan || `${tashkentToday().slice(0, 8)}01`;
    const to = sp.gacha || tashkentToday();
    const period = cashPeriod(from, to);
    if (!period) return (
      <div className="card space-y-2 text-sm" role="alert">
        <p>Davr noto‘g‘ri. Boshlanish sanasi yakun sanasidan keyin bo‘lishi mumkin emas.</p>
        <Link href="/pul" className="text-brand-600 underline">Joriy oyga qaytish</Link>
      </div>
    );
    const payments = await readAll((lo, hi) => supabase
      .from("payments")
      .select("id, order_id, direction, kind, amount, method, paid_at, note, author:members!created_by(full_name), order:orders(number, is_test)", { count: "exact" })
      .eq("company_id", company.id)
      .is("voided_at", null)
      .gte("paid_at", period.start)
      .lt("paid_at", period.endExclusive)
      .order("paid_at", { ascending: false }).order("id")
      .range(lo, hi), r => r.id);
    const summary = payments && cashSummary(payments);
    if (!summary) return <Incomplete />;
    const { byMethod, inTotal, outTotal, excluded } = summary;
    const size = 100;
    const pages = Math.max(1, Math.ceil(summary.rows.length / size));
    const page = Math.min(pages, Math.max(1, Math.trunc(Number(sp.sahifa) || 1)));
    const rows = summary.rows.slice((page - 1) * size, page * size);
    const link = (n: number) => `/pul?dan=${from}&gacha=${to}&sahifa=${n}`;

    return (
      <div className="grid gap-4 lg:grid-cols-3">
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
            <button className="btn-ghost">Ko&apos;rsatish</button>
          </form>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="card">
              <div className="text-xs text-slate-500">Kirim</div>
              <div className="text-xl font-bold text-emerald-700">{formatSum(inTotal)}</div>
            </div>
            <div className="card">
              <div className="text-xs text-slate-500">Chiqim{!canCost && " (sizga ko'rinadigan)"}</div>
              <div className="text-xl font-bold text-rose-700">{formatSum(outTotal)}</div>
            </div>
            <div className="card">
              <div className="text-xs text-slate-500">Farq</div>
              <div className="text-xl font-bold">{formatSum(inTotal - outTotal)}</div>
            </div>
          </div>

          <div className="card text-sm">
            <h2 className="mb-2 font-semibold">Usul bo&apos;yicha</h2>
            {[...byMethod.entries()].map(([m, v]) => (
              <p key={m} className="flex justify-between py-0.5">
                <span>{METHOD_LABEL[m as PaymentMethod]}</span>
                <span>
                  <span className="text-emerald-700">+{formatSum(v.inn)}</span>
                  {v.out > 0 && <span className="ml-3 text-rose-700">−{formatSum(v.out)}</span>}
                </span>
              </p>
            ))}
            {!byMethod.size && <p className="text-slate-500">Bu davrda to&apos;lov yo&apos;q.</p>}
          </div>

          <div className="flex flex-wrap items-center gap-3 text-sm text-slate-600">
            <p>Davr bo‘yicha {summary.rows.length} ta to‘lov. {excluded > 0 && `${excluded} ta TEST to‘lovi ajratildi.`}</p>
            {page > 1 && <Link className="btn-ghost" href={link(page - 1)}>← Oldingi</Link>}
            {pages > 1 && <span>{page} / {pages}</span>}
            {page < pages && <Link className="btn-ghost" href={link(page + 1)}>Keyingi →</Link>}
          </div>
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
    const [debts, tests] = await Promise.all([
      readAll((lo, hi) => supabase.from("debtors")
        .select("order_id, number, status, revenue, paid_by_customer, customer_debt, customer_name, customer_phone, last_paid_at", { count: "exact" })
        .eq("company_id", company.id).order("customer_debt", { ascending: false }).order("order_id")
        .range(lo, hi), r => r.order_id),
      readAll((lo, hi) => supabase.from("orders").select("id", { count: "exact" })
        .eq("company_id", company.id).eq("is_test", true).order("id").range(lo, hi), r => r.id),
    ]);
    if (!debts || !tests) return <Incomplete />;
    const excluded = new Set(tests.map(o => o.id));
    const rows = debts.filter(r => !excluded.has(r.order_id));
    const total = rows.reduce((a, r) => a + r.customer_debt, 0);
    if (!Number.isSafeInteger(total)) return <Incomplete />;

    return (
      <div className="space-y-3">
        <div className="card">
          <div className="text-xs text-slate-500">Mijozlarning umumiy qarzi</div>
          <div className="text-2xl font-bold text-rose-700">{formatSum(total)}</div>
          <p className="text-xs text-slate-500">Hali topshirilmagan buyurtmalarning qoldig&apos;i ham kiradi.</p>
        </div>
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
    const [rows, orders] = await Promise.all([
      readAll((lo, hi) => supabase.from("order_finance")
        .select("order_id, number, status, cost_total, paid_to_factory, factory_debt", { count: "exact" })
        .eq("company_id", company.id).eq("is_test", false).not("status", "in", "(draft,cancelled)")
        .order("order_id").range(lo, hi), r => r.order_id),
      readAll((lo, hi) => supabase.from("orders")
        .select("id, factory:factories(id, name)", { count: "exact" })
        .eq("company_id", company.id).eq("is_test", false).not("factory_id", "is", null)
        .order("id").range(lo, hi), r => r.id),
    ]);
    if (!rows || !orders || orders.some(o => !one(o.factory))) return <Incomplete />;
    type Group = { id: string; name: string; debt: number; orders: { id: string; number: string; debt: number }[] };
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
      const g: Group = groups.get(f.id) ?? { id: f.id, name: f.name, debt: 0, orders: [] };
      g.debt += r.factory_debt;
      g.orders.push({ id: r.order_id, number: r.number, debt: r.factory_debt });
      groups.set(f.id, g);
    });
    if ([...groups.values()].some(g => !Number.isSafeInteger(g.debt))) return <Incomplete />;
    const list = [...groups.values()].sort((a, b) => b.debt - a.debt);

    return (
      <div className="space-y-3">
        {missing > 0 && (
          <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
            {missing} ta buyurtmada zavod narxi kiritilmagan — ular hisobga kirmadi.
          </p>
        )}
        {list.map((g) => (
          <section key={g.id} className="card space-y-2">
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
