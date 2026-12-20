import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireAnyPerm } from "@/lib/session";
import { can } from "@/lib/permissions";
import { ProductForm, type Photo } from "../ProductForm";
import { StockMoveForm, StockTransferForm } from "../StockForms";
import { companyLists } from "@/lib/settings";
import { MOVE_LABEL, type StockMode, type StockMoveKind } from "@/lib/catalog";
import { formatDateTime, formatSum } from "@/lib/format";

export default async function ProductPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { member, company } = await requireAnyPerm("factories.edit", "stock.edit");
  const canCost = can(member, "costs.view");
  const canEdit = can(member, "factories.edit");
  const supabase = await createClient();

  const [{ data: p }, cost, { data: factories }, { data: warehouses }, { data: levels }, { data: moves }] = await Promise.all([
    supabase
      .from("products")
      .select(
        "id, name, category, base_price, factory_id, is_active, sku, barcode, brand, description, material, video_url, width_mm, height_mm, depth_mm, warranty_months, colors, stock_mode, min_stock, photos",
      )
      .eq("id", id)
      .maybeSingle(),
    canCost
      ? supabase.from("product_costs").select("cost_price").eq("product_id", id).maybeSingle()
      : Promise.resolve({ data: null }),
    supabase.from("factories").select("id, name").order("name"),
    supabase.from("warehouses").select("id, name, is_active").order("name"),
    supabase.from("stock_levels").select("warehouse_id, on_hand, reserved").eq("product_id", id),
    supabase
      .from("stock_movements")
      .select("id, kind, qty, note, created_at, warehouse_id, unit_cost, members:created_by(full_name)")
      .eq("product_id", id)
      .order("created_at", { ascending: false })
      .limit(50),
  ]);
  if (!p) notFound();

  const paths = (p.photos ?? []) as string[];
  let photos: Photo[] = [];
  if (paths.length) {
    const { data } = await supabase.storage.from("order-files").createSignedUrls(paths, 3600);
    photos = paths.map((path, i) => ({ path, url: data?.[i]?.signedUrl ?? null }));
  }

  const whName = new Map((warehouses ?? []).map((w) => [w.id, w.name]));
  const activeWh = (warehouses ?? []).filter((w) => w.is_active);
  const lv = (levels ?? []) as { warehouse_id: string; on_hand: number; reserved: number }[];
  const onHand = lv.reduce((s, l) => s + l.on_hand, 0);
  const reserved = lv.reduce((s, l) => s + l.reserved, 0);
  const available = onHand - reserved;
  const low = p.stock_mode === "stock" && available <= (p.min_stock ?? 0);

  return (
    <div className="max-w-3xl space-y-4">
      <div>
        <Link href="/katalog" className="text-sm text-slate-500 hover:text-brand-600">← Katalog</Link>
        <h1 className="text-2xl font-bold">{p.name}</h1>
        <p className="text-sm text-slate-500">
          {p.sku}
          {p.barcode ? ` · ${p.barcode}` : ""}
          {p.video_url && (
            <>
              {" · "}
              <a href={p.video_url} target="_blank" rel="noreferrer" className="text-brand-600 hover:underline">video</a>
            </>
          )}
        </p>
      </div>

      <section className="card space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-semibold">Qoldiq</h2>
          <Link href="/katalog/ombor" className="text-sm text-brand-600 hover:underline">Omborlar →</Link>
        </div>
        <div className="grid grid-cols-3 gap-3 text-center">
          <Kpi label="Omborda" value={onHand} />
          <Kpi label="Rezervda" value={reserved} />
          <Kpi label="Bo'sh" value={available} tone={low ? "text-rose-600" : "text-emerald-700"} />
        </div>
        {low && <p className="text-sm text-rose-600">Kam qoldi: minimal qoldiq {p.min_stock} dona.</p>}
        {p.stock_mode !== "stock" && (
          <p className="text-xs text-slate-500">Bu mahsulot buyurtma asosida — omborda turishi shart emas. Ko&apos;rgazma namunasi bo&apos;lsa, shu yerda yuritish mumkin.</p>
        )}
        {lv.length > 0 && (
          <table className="w-full text-sm">
            <tbody className="divide-y divide-slate-100">
              {lv.map((l) => (
                <tr key={l.warehouse_id}>
                  <td className="py-1">{whName.get(l.warehouse_id) ?? "—"}</td>
                  <td className="py-1 text-right">{l.on_hand} dona</td>
                  <td className="py-1 text-right text-slate-500">{l.reserved ? `rezerv ${l.reserved}` : ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {activeWh.length === 0 ? (
        <div className="card text-sm text-slate-600">
          Ombor harakati uchun avval <Link href="/katalog/ombor" className="text-brand-600 hover:underline">ombor qo&apos;shing</Link>
          {canEdit ? "." : " (buni katalog tahrirlovchisi qiladi)."}
        </div>
      ) : (
        <>
          <StockMoveForm productId={p.id} warehouses={activeWh} canCost={canCost} />
          {activeWh.length > 1 && <StockTransferForm productId={p.id} warehouses={activeWh} />}
        </>
      )}

      {canEdit && (
      <ProductForm
        productId={p.id}
        initial={{
          ...p,
          stock_mode: p.stock_mode as StockMode,
          colors: (p.colors ?? []) as string[],
          cost_price: (cost.data as { cost_price: number } | null)?.cost_price ?? null,
        }}
        factories={factories ?? []}
        canCost={canCost}
        categories={(await companyLists(supabase, company.id)).categories}
        companyId={company.id}
        photos={photos}
      />
      )}

      {(moves?.length ?? 0) > 0 && (
        <section className="card overflow-x-auto p-0">
          <h2 className="border-b border-slate-100 px-4 py-2 font-semibold">Harakatlar tarixi</h2>
          <table className="w-full text-sm">
            <tbody className="divide-y divide-slate-100">
              {moves!.map((m) => {
                const sign = m.kind === "out" || m.kind === "transfer_out" ? "−" : m.kind === "adjust" ? (m.qty > 0 ? "+" : "") : m.kind === "in" || m.kind === "transfer_in" ? "+" : "";
                const who = (m.members as unknown as { full_name: string } | null)?.full_name;
                return (
                  <tr key={m.id}>
                    <td className="whitespace-nowrap px-4 py-2 text-slate-500">{formatDateTime(m.created_at)}</td>
                    <td className="px-4 py-2">{MOVE_LABEL[m.kind as StockMoveKind]}</td>
                    <td className="px-4 py-2 text-right font-medium">
                      {sign}
                      {m.kind === "adjust" ? m.qty : Math.abs(m.qty)}
                    </td>
                    <td className="px-4 py-2 text-slate-500">{whName.get(m.warehouse_id)}</td>
                    <td className="px-4 py-2 text-slate-500">
                      {m.note}
                      {canCost && m.unit_cost ? ` · ${formatSum(m.unit_cost)}` : ""}
                      {who ? ` · ${who}` : ""}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}

function Kpi({ label, value, tone = "" }: { label: string; value: number; tone?: string }) {
  return (
    <div className="rounded bg-slate-50 p-2">
      <div className={`text-xl font-bold ${tone}`}>{value}</div>
      <div className="text-xs text-slate-500">{label}</div>
    </div>
  );
}
