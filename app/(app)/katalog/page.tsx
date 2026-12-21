import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { formatSum } from "@/lib/leads";
import { ProductForm } from "./ProductForm";
import { ImportCsvForm } from "./StockForms";
import { companyLists } from "@/lib/settings";

type Row = {
  id: string;
  name: string;
  category: string;
  base_price: number;
  is_active: boolean;
  factory_id: string | null;
  sku: string | null;
  barcode: string | null;
  brand: string | null;
  stock_mode: string;
};

export default async function CatalogPage({ searchParams }: { searchParams: Promise<{ q?: string; f?: string }> }) {
  const { q = "", f = "" } = await searchParams;
  const { member, company } = await getSession();
  const supabase = await createClient();
  const canEdit = can(member, "factories.edit");
  const canCost = can(member, "costs.view");
  const canStock = canEdit || can(member, "stock.edit");

  const [{ data: rawProducts }, costs, factories, { data: stock }] = await Promise.all([
    supabase
      .from("products")
      .select("id, name, category, base_price, is_active, factory_id, sku, barcode, brand, stock_mode")
      .order("category")
      .order("name"),
    canCost ? supabase.from("product_costs").select("product_id, cost_price") : Promise.resolve({ data: [] }),
    canEdit ? supabase.from("factories").select("id, name").order("name") : Promise.resolve({ data: [] }),
    supabase.from("product_stock").select("product_id, on_hand, available, low_stock"),
  ]);

  const stockBy = new Map(
    ((stock ?? []) as { product_id: string; on_hand: number; available: number; low_stock: boolean }[]).map((s) => [s.product_id, s]),
  );
  const needle = q.trim().toLowerCase();
  const products = ((rawProducts ?? []) as Row[]).filter((p) => {
    if (f === "stock" && p.stock_mode !== "stock") return false;
    if (f === "low" && !stockBy.get(p.id)?.low_stock) return false;
    if (f === "inactive" && p.is_active) return false;
    if (!needle) return true;
    return [p.name, p.sku, p.barcode, p.brand, p.category].some((v) => v?.toLowerCase().includes(needle));
  });
  const lowCount = [...stockBy.values()].filter((s) => s.low_stock).length;

  const cost = new Map<string, number>(
    ((costs.data ?? []) as { product_id: string; cost_price: number }[]).map((c) => [c.product_id, c.cost_price]),
  );
  const factoryName = new Map(((factories.data ?? []) as { id: string; name: string }[]).map((x) => [x.id, x.name]));
  const byCategory = new Map<string, Row[]>();
  products.forEach((p) => byCategory.set(p.category, [...(byCategory.get(p.category) ?? []), p]));

  const filters = [
    { key: "", label: "Hammasi" },
    { key: "stock", label: "Omborda turadigan" },
    { key: "low", label: `Kam qolgan${lowCount ? ` (${lowCount})` : ""}` },
    { key: "inactive", label: "Nofaol" },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold">Mahsulot katalogi</h1>
          <p className="text-sm text-slate-600">Buyurtma formasida shu ro&apos;yxatdan tanlanadi va narx avtomatik qo&apos;yiladi.</p>
        </div>
        {canStock && (
          <div className="flex gap-2">
            <Link href="/katalog/ombor" className="btn-ghost">Omborlar</Link>
            {/* CSV fayl — route handler, sahifa emas */}
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            {canEdit && <a href="/katalog/eksport" className="btn-ghost">CSV eksport</a>}
          </div>
        )}
      </div>

      {canEdit && (
        <ProductForm productId={null} factories={(factories.data ?? []) as { id: string; name: string }[]} canCost={canCost} compact categories={(await companyLists(supabase, company.id)).categories} />
      )}

      {canEdit && (
        <details className="card">
          <summary className="cursor-pointer font-semibold">CSV dan import</summary>
          <div className="mt-3">
            <ImportCsvForm />
          </div>
        </details>
      )}

      <form className="flex flex-wrap items-center gap-2">
        <input name="q" defaultValue={q} className="input max-w-xs" placeholder="Nomi, SKU, shtrix-kod, brend..." aria-label="Qidirish" />
        {f && <input type="hidden" name="f" value={f} />}
        <button className="btn-ghost">Qidirish</button>
        <div className="flex flex-wrap gap-1">
          {filters.map((x) => {
            const params = new URLSearchParams();
            if (q) params.set("q", q);
            if (x.key) params.set("f", x.key);
            const qs = params.toString();
            return (
              <Link
                key={x.key}
                href={`/katalog${qs ? `?${qs}` : ""}`}
                className={`rounded px-2 py-1 text-xs ${f === x.key ? "bg-brand-600 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}
              >
                {x.label}
              </Link>
            );
          })}
        </div>
      </form>

      {[...byCategory.entries()].map(([cat, list]) => (
        <section key={cat} className="card overflow-x-auto p-0">
          <h2 className="border-b border-slate-100 px-4 py-2 font-semibold">{cat}</h2>
          <table className="w-full text-sm">
            <tbody className="divide-y divide-slate-100">
              {list.map((p) => {
                const c = cost.get(p.id);
                const margin = c && p.base_price ? Math.round(((p.base_price - c) / p.base_price) * 100) : null;
                const s = stockBy.get(p.id);
                return (
                  <tr key={p.id} className={p.is_active ? "" : "text-slate-400"}>
                    <td className="whitespace-nowrap px-4 py-2 font-mono text-xs text-slate-500">{p.sku}</td>
                    <td className="px-4 py-2">
                      {canStock ? (
                        <Link href={`/katalog/${p.id}`} className="hover:text-brand-600">{p.name}</Link>
                      ) : (
                        p.name
                      )}
                      {p.brand && <span className="ml-1 text-xs text-slate-500">· {p.brand}</span>}
                      {!p.is_active && <span className="ml-2 text-xs">(nofaol)</span>}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2 text-right">
                      {p.stock_mode === "stock" || (s && s.on_hand > 0) ? (
                        <span className={`rounded px-1.5 py-0.5 text-xs ${s?.low_stock ? "bg-rose-50 text-rose-700" : "bg-emerald-50 text-emerald-700"}`}>
                          {s?.available ?? 0} dona
                        </span>
                      ) : (
                        <span className="text-xs text-slate-400">buyurtmaga</span>
                      )}
                    </td>
                    {canEdit && <td className="px-4 py-2 text-slate-500">{factoryName.get(p.factory_id ?? "") ?? "—"}</td>}
                    <td className="whitespace-nowrap px-4 py-2 text-right">{formatSum(p.base_price)}</td>
                    {canCost && (
                      <>
                        <td className="whitespace-nowrap px-4 py-2 text-right text-slate-500">{c ? formatSum(c) : "—"}</td>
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
      {!products.length && (
        <div className="card text-sm text-slate-500">{rawProducts?.length ? "Hech narsa topilmadi." : "Katalog bo'sh."}</div>
      )}
    </div>
  );
}
