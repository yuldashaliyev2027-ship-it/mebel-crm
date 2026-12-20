import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { requireAnyPerm } from "@/lib/session";
import { can } from "@/lib/permissions";
import { formatPhone, formatSum, SOURCE_LABEL, type LeadSource } from "@/lib/leads";
import { formatDate } from "@/lib/format";

type Search = { q?: string; tur?: string };

const FILTERS = [
  { key: "", label: "Hammasi" },
  { key: "xaridor", label: "Xarid qilganlar" },
  { key: "qarz", label: "Qarzdorlar" },
  { key: "ochiq", label: "Ochiq lidi bor" },
];

export default async function CustomersPage({ searchParams }: { searchParams: Promise<Search> }) {
  const { member } = await requireAnyPerm("leads.edit", "orders.edit", "orders.view_all");
  const sp = await searchParams;
  const money = can(member, "money.view");
  const supabase = await createClient();

  let query = supabase
    .from("customer_overview")
    .select("id, full_name, phone, address, is_test, orders_count, revenue, paid, debt, last_order_at, leads_count, open_leads, first_source, last_activity_at")
    .order("last_activity_at", { ascending: false })
    .limit(300);

  const q = sp.q?.trim().replace(/[,()%]/g, " ");
  if (q) {
    const digits = q.replace(/\D/g, "");
    query = digits.length >= 4 ? query.ilike("phone_key", `%${digits.slice(-9)}%`) : query.ilike("full_name", `%${q}%`);
  }
  if (sp.tur === "xaridor") query = query.gt("orders_count", 0);
  if (sp.tur === "qarz" && money) query = query.gt("debt", 0);
  if (sp.tur === "ochiq") query = query.gt("open_leads", 0);

  const { data: rows, error } = await query;

  const href = (patch: Partial<Search>) => {
    const p = new URLSearchParams(Object.entries({ ...sp, ...patch }).filter(([, v]) => v) as [string, string][]);
    const s = p.toString();
    return `/mijozlar${s ? `?${s}` : ""}`;
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Mijozlar</h1>
        <p className="text-sm text-slate-600">{rows?.length ?? 0} ta mijoz</p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {FILTERS.filter((f) => f.key !== "qarz" || money).map((f) => (
          <Link
            key={f.key}
            href={href({ tur: f.key || undefined })}
            className={`rounded-full px-3 py-1 text-sm ${
              (sp.tur ?? "") === f.key ? "bg-ink text-white" : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
            }`}
          >
            {f.label}
          </Link>
        ))}
        <form action="/mijozlar" className="ml-auto">
          {sp.tur && <input type="hidden" name="tur" value={sp.tur} />}
          <input name="q" defaultValue={sp.q} placeholder="Ism yoki telefon..." className="input w-56 py-1" />
        </form>
      </div>

      {error ? (
        <p className="text-sm text-red-600">{error.message}</p>
      ) : !rows?.length ? (
        <p className="card text-sm text-slate-600">Mijoz topilmadi. Lid tasdiqlansa yoki buyurtma ochilsa, mijoz kartasi shu yerda paydo bo&apos;ladi.</p>
      ) : (
        <div className="card overflow-x-auto p-0">
          <table className="w-full text-sm">
            <thead className="border-b bg-slate-50 text-left text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-2">Mijoz</th>
                <th className="px-4 py-2">Birinchi manba</th>
                <th className="px-4 py-2 text-right">Buyurtma</th>
                <th className="px-4 py-2 text-right">Jami savdo</th>
                {money && <th className="px-4 py-2 text-right">Qarz</th>}
                <th className="px-4 py-2">Oxirgi harakat</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {rows.map((c) => (
                <tr key={c.id} className="hover:bg-slate-50">
                  <td className="px-4 py-2">
                    <Link href={`/mijozlar/${c.id}`} className="font-medium text-brand-600 hover:underline">
                      {c.full_name}
                    </Link>
                    {c.is_test && <span className="ml-2 rounded bg-slate-200 px-1.5 text-xs">TEST</span>}
                    {(c.open_leads ?? 0) > 0 && (
                      <span className="ml-2 rounded bg-amber-50 px-1.5 text-xs text-amber-800">{c.open_leads} ochiq lid</span>
                    )}
                    <div className="text-xs text-slate-500">{formatPhone(c.phone)}</div>
                  </td>
                  <td className="px-4 py-2">{c.first_source ? SOURCE_LABEL[c.first_source as LeadSource] : "—"}</td>
                  <td className="px-4 py-2 text-right">{c.orders_count}</td>
                  <td className="px-4 py-2 text-right">{c.revenue ? formatSum(c.revenue) : "—"}</td>
                  {money && (
                    <td className={`px-4 py-2 text-right ${(c.debt ?? 0) > 0 ? "font-medium text-rose-700" : ""}`}>
                      {(c.debt ?? 0) > 0 ? formatSum(c.debt) : "—"}
                    </td>
                  )}
                  <td className="px-4 py-2 text-slate-600">{formatDate(c.last_activity_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
