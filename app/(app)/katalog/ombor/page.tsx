import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { requireAnyPerm } from "@/lib/session";
import { can } from "@/lib/permissions";
import { WarehouseForm } from "../StockForms";
import { MOVE_LABEL, type StockMoveKind } from "@/lib/catalog";
import { formatDateTime, formatSum } from "@/lib/format";

export default async function WarehousesPage() {
  const { member } = await requireAnyPerm("factories.edit", "stock.edit");
  const canEdit = can(member, "factories.edit");
  const canCost = can(member, "costs.view");
  const supabase = await createClient();

  const [{ data: warehouses }, { data: levels }, { data: stock }, { data: products }, { data: moves }] = await Promise.all([
    supabase.from("warehouses").select("id, name, address, is_active").order("name"),
    supabase.from("stock_levels").select("warehouse_id, product_id, on_hand, reserved"),
    supabase.from("product_stock").select("product_id, on_hand, reserved, available, low_stock, min_stock, stock_value"),
    supabase.from("products").select("id, name, sku"),
    supabase
      .from("stock_movements")
      .select("id, kind, qty, note, created_at, warehouse_id, product_id")
      .order("created_at", { ascending: false })
      .limit(30),
  ]);

  const prod = new Map((products ?? []).map((p) => [p.id, p]));
  const whName = new Map((warehouses ?? []).map((w) => [w.id, w.name]));
  const perWh = new Map<string, { items: number; units: number }>();
  (levels ?? []).forEach((l) => {
    const cur = perWh.get(l.warehouse_id) ?? { items: 0, units: 0 };
    if (l.on_hand > 0) {
      cur.items++;
      cur.units += l.on_hand;
    }
    perWh.set(l.warehouse_id, cur);
  });
  type S = { product_id: string; on_hand: number; reserved: number; available: number; low_stock: boolean; min_stock: number; stock_value: number | null };
  const st = (stock ?? []) as S[];
  const low = st.filter((s) => s.low_stock);
  const totalValue = st.reduce((sum, s) => sum + (s.stock_value ?? 0), 0);

  return (
    <div className="max-w-4xl space-y-4">
      <div>
        <Link href="/katalog" className="text-sm text-slate-500 hover:text-brand-600">← Katalog</Link>
        <h1 className="text-2xl font-bold">Omborlar</h1>
        <p className="text-sm text-slate-600">
          Ko&apos;rgazma zali yoki sklad. Qoldiq faqat harakatlardan hisoblanadi: kirim, chiqim, rezerv, ko&apos;chirish, inventarizatsiya.
        </p>
      </div>

      {canCost && totalValue > 0 && (
        <div className="card text-sm">
          Ombordagi tovar qiymati (tannarxda): <b>{formatSum(totalValue)}</b>
        </div>
      )}

      <section className="card space-y-2">
        <h2 className="font-semibold">Ombor ro&apos;yxati</h2>
        {(warehouses ?? []).length === 0 && <p className="text-sm text-slate-500">Hali ombor yo&apos;q.</p>}
        {(warehouses ?? []).map((w) => {
          const s = perWh.get(w.id);
          return (
            <div key={w.id} className="space-y-1 border-t border-slate-100 pt-2 first:border-0 first:pt-0">
              {canEdit ? <WarehouseForm warehouse={w} /> : <p className="font-medium">{w.name}{w.address ? ` · ${w.address}` : ""}</p>}
              <p className="text-xs text-slate-500">{s ? `${s.items} xil mahsulot, ${s.units} dona` : "Bo'sh"}</p>
            </div>
          );
        })}
      </section>

      {canEdit && <WarehouseForm />}

      <section className="card overflow-x-auto p-0">
        <h2 className="border-b border-slate-100 px-4 py-2 font-semibold">Kam qolganlar</h2>
        {low.length === 0 ? (
          <p className="px-4 py-3 text-sm text-slate-500">Hammasi joyida.</p>
        ) : (
          <table className="w-full text-sm">
            <tbody className="divide-y divide-slate-100">
              {low.map((s) => {
                const p = prod.get(s.product_id);
                return (
                  <tr key={s.product_id}>
                    <td className="px-4 py-2 font-mono text-xs text-slate-500">{p?.sku}</td>
                    <td className="px-4 py-2">
                      <Link href={`/katalog/${s.product_id}`} className="hover:text-brand-600">{p?.name ?? "—"}</Link>
                    </td>
                    <td className="px-4 py-2 text-right text-rose-600">{s.available} dona bo&apos;sh</td>
                    <td className="px-4 py-2 text-right text-slate-500">min {s.min_stock}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>

      <section className="card overflow-x-auto p-0">
        <h2 className="border-b border-slate-100 px-4 py-2 font-semibold">So&apos;nggi harakatlar</h2>
        {(moves ?? []).length === 0 ? (
          <p className="px-4 py-3 text-sm text-slate-500">Hali harakat yo&apos;q. Mahsulot sahifasidan kirim qiling.</p>
        ) : (
          <table className="w-full text-sm">
            <tbody className="divide-y divide-slate-100">
              {moves!.map((m) => (
                <tr key={m.id}>
                  <td className="whitespace-nowrap px-4 py-2 text-slate-500">{formatDateTime(m.created_at)}</td>
                  <td className="px-4 py-2">
                    <Link href={`/katalog/${m.product_id}`} className="hover:text-brand-600">{prod.get(m.product_id)?.name ?? "—"}</Link>
                  </td>
                  <td className="px-4 py-2">{MOVE_LABEL[m.kind as StockMoveKind]}</td>
                  <td className="px-4 py-2 text-right">{m.qty}</td>
                  <td className="px-4 py-2 text-slate-500">{whName.get(m.warehouse_id)}</td>
                  <td className="px-4 py-2 text-slate-500">{m.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
