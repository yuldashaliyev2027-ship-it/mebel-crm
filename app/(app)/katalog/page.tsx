import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { formatSum } from "@/lib/leads";
import { ProductForm } from "./ProductForm";
import { companyLists } from "@/lib/settings";

export default async function CatalogPage() {
  const { member, company } = await getSession();
  const supabase = await createClient();
  const canEdit = can(member, "factories.edit");
  const canCost = can(member, "costs.view");

  const [{ data: products }, costs, factories] = await Promise.all([
    supabase.from("products").select("id, name, category, base_price, is_active, factory_id").order("category").order("name"),
    canCost ? supabase.from("product_costs").select("product_id, cost_price") : Promise.resolve({ data: [] }),
    canEdit ? supabase.from("factories").select("id, name").order("name") : Promise.resolve({ data: [] }),
  ]);

  const cost = new Map<string, number>(
    ((costs.data ?? []) as { product_id: string; cost_price: number }[]).map((c) => [c.product_id, c.cost_price]),
  );
  const factoryName = new Map(((factories.data ?? []) as { id: string; name: string }[]).map((f) => [f.id, f.name]));
  const byCategory = new Map<string, NonNullable<typeof products>>();
  products?.forEach((p) => byCategory.set(p.category, [...(byCategory.get(p.category) ?? []), p]));

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold">Mahsulot katalogi</h1>
        <p className="text-sm text-slate-600">Buyurtma formasida shu ro&apos;yxatdan tanlanadi va narx avtomatik qo&apos;yiladi.</p>
      </div>

      {canEdit && (
        <ProductForm productId={null} factories={(factories.data ?? []) as { id: string; name: string }[]} canCost={canCost} compact categories={(await companyLists(supabase, company.id)).categories} />
      )}

      {[...byCategory.entries()].map(([cat, list]) => (
        <section key={cat} className="card overflow-x-auto p-0">
          <h2 className="border-b border-slate-100 px-4 py-2 font-semibold">{cat}</h2>
          <table className="w-full text-sm">
            <tbody className="divide-y divide-slate-100">
              {list.map((p) => {
                const c = cost.get(p.id);
                const margin = c && p.base_price ? Math.round(((p.base_price - c) / p.base_price) * 100) : null;
                return (
                  <tr key={p.id} className={p.is_active ? "" : "text-slate-400"}>
                    <td className="px-4 py-2">
                      {canEdit ? (
                        <Link href={`/katalog/${p.id}`} className="hover:text-brand-600">{p.name}</Link>
                      ) : (
                        p.name
                      )}
                      {!p.is_active && <span className="ml-2 text-xs">(nofaol)</span>}
                    </td>
                    {canEdit && <td className="px-4 py-2 text-slate-500">{factoryName.get(p.factory_id ?? "") ?? "—"}</td>}
                    <td className="px-4 py-2 text-right">{formatSum(p.base_price)}</td>
                    {canCost && (
                      <>
                        <td className="px-4 py-2 text-right text-slate-500">{c ? formatSum(c) : "—"}</td>
                        <td className={`px-4 py-2 text-right ${margin !== null && margin < 15 ? "text-rose-600" : "text-emerald-700"}`}>
                          {margin !== null ? `${margin}%` : ""}
                        </td>
                      </>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      ))}
      {!products?.length && <div className="card text-sm text-slate-500">Katalog bo&apos;sh.</div>}
    </div>
  );
}
