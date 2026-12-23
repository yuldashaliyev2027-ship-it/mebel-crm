import Link from "next/link";
import { one } from "@/lib/one";
import { createClient } from "@/lib/supabase/server";
import { requireAnyPerm } from "@/lib/session";
import { can } from "@/lib/permissions";
import { formatPhone, formatSum } from "@/lib/leads";
import { ORDER_STATUS, type OrderStatus } from "@/lib/orders";

type Search = { holat?: string; q?: string; kim?: string };

const GROUPS: { key: string; label: string; statuses: OrderStatus[] }[] = [
  { key: "faol", label: "Faol", statuses: ["draft", "confirmed", "advance_paid", "sent_to_factory", "in_production", "quality_check", "ready", "delivering", "installing"] },
  { key: "qoralama", label: "Qoralama", statuses: ["draft"] },
  { key: "zavodda", label: "Zavodda", statuses: ["sent_to_factory", "in_production", "quality_check"] },
  { key: "tayyor", label: "Tayyor / yo'lda", statuses: ["ready", "delivering", "installing"] },
  { key: "yopilgan", label: "Topshirilgan", statuses: ["delivered", "closed"] },
  { key: "bekor", label: "Bekor", statuses: ["cancelled"] },
];

export default async function OrdersPage({ searchParams }: { searchParams: Promise<Search> }) {
  const { member } = await requireAnyPerm("orders.edit", "orders.view_all");
  const sp = await searchParams;
  const supabase = await createClient();
  const group = GROUPS.find((g) => g.key === sp.holat) ?? GROUPS[0];
  const seeAll = can(member, "orders.view_all");

  let query = supabase
    .from("orders")
    .select(
      "id, is_test, number, status, sale_total, discount, deadline, created_at, customer:customers(full_name, phone), manager:members!manager_id(full_name), factory:factories(name)",
    )
    .in("status", group.statuses)
    .order("created_at", { ascending: false })
    .limit(200);

  if (sp.kim === "men" || !seeAll) query = query.eq("manager_id", member.id);
  const q = sp.q?.trim();
  if (q) query = query.ilike("number", `%${q.replace(/[%,()]/g, "")}%`);

  const { data: orders, error } = await query;
  const today = new Date(Date.now() + 5 * 3_600_000).toISOString().slice(0, 10);

  const href = (patch: Partial<Search>) => {
    const p = new URLSearchParams(
      Object.entries({ ...sp, ...patch }).filter(([, v]) => v) as [string, string][],
    );
    const qs = p.toString();
    return `/buyurtmalar${qs ? `?${qs}` : ""}`;
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Buyurtmalar</h1>
        {can(member, "orders.edit") && <Link href="/buyurtmalar/yangi" className="btn">+ Yangi buyurtma</Link>}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {GROUPS.map((g) => (
          <Link
            key={g.key}
            href={href({ holat: g.key })}
            className={`rounded-full px-3 py-1 text-sm ${
              g.key === group.key ? "bg-ink text-white" : "border border-slate-300 bg-white hover:bg-slate-50"
            }`}
          >
            {g.label}
          </Link>
        ))}
        {seeAll && (
          <Link
            href={href({ kim: sp.kim === "men" ? undefined : "men" })}
            className={`rounded-full px-3 py-1 text-sm ${
              sp.kim === "men" ? "bg-brand-600 text-white" : "border border-slate-300 bg-white hover:bg-slate-50"
            }`}
          >
            Faqat meniki
          </Link>
        )}
        <form action="/buyurtmalar" className="ml-auto">
          {sp.kim === "men" && <input type="hidden" name="kim" value="men" />}
          {sp.holat && <input type="hidden" name="holat" value={sp.holat} />}
          <input name="q" defaultValue={sp.q} placeholder="Raqam: MB-2026-0012" className="input w-52 py-1" />
        </form>
      </div>

      {error && <p className="text-sm text-red-600">{error.message}</p>}

      <div className="card overflow-x-auto p-0">
        <table className="w-full text-sm">
          <thead className="border-b border-slate-200 text-left text-xs uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">Raqam</th>
              <th className="px-4 py-3">Mijoz</th>
              <th className="px-4 py-3">Holat</th>
              <th className="px-4 py-3 text-right">Summa</th>
              <th className="px-4 py-3">Muddat</th>
              <th className="px-4 py-3">Zavod</th>
              <th className="px-4 py-3">Menejer</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {orders?.map((o) => {
              const c = one<{ full_name: string; phone: string }>(o.customer);
              const st = ORDER_STATUS[o.status as OrderStatus];
              const late = o.deadline && o.deadline < today && !["delivered", "closed", "cancelled"].includes(o.status);
              return (
                <tr key={o.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3">
                    <Link href={`/buyurtmalar/${o.id}`} className="font-medium text-brand-600 hover:underline">
                      {o.number} {o.is_test && <span className="text-xs text-amber-800">TEST</span>}
                    </Link>
                  </td>
                  <td className="px-4 py-3">
                    <div>{c?.full_name}</div>
                    <div className="text-xs text-slate-500">{formatPhone(c?.phone)}</div>
                  </td>
                  <td className="px-4 py-3">
                    <span className={`rounded px-2 py-0.5 text-xs ${st.badge}`}>{st.label}</span>
                  </td>
                  <td className="px-4 py-3 text-right">{formatSum(o.sale_total - o.discount)}</td>
                  <td className={`px-4 py-3 ${late ? "font-medium text-rose-600" : ""}`}>{o.deadline ?? "—"}</td>
                  <td className="px-4 py-3">{one<{ name: string }>(o.factory)?.name ?? "—"}</td>
                  <td className="px-4 py-3">{one<{ full_name: string }>(o.manager)?.full_name ?? "—"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {!orders?.length && <p className="p-4 text-sm text-slate-500">Bu bo&apos;limda buyurtma yo&apos;q.</p>}
      </div>
    </div>
  );
}
