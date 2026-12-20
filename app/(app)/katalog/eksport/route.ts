import { createClient } from "@/lib/supabase/server";
import { requirePerm } from "@/lib/session";
import { can } from "@/lib/permissions";
import { CSV_COLUMNS, csvEscape } from "@/lib/catalog";

/** Katalog CSV: Excel uchun BOM + nuqta-vergul emas, vergul (import ikkalasini ham o'qiydi) */
export async function GET() {
  const { member } = await requirePerm("factories.edit");
  const canCost = can(member, "costs.view");
  const supabase = await createClient();

  const [{ data: products, error }, costs] = await Promise.all([
    supabase
      .from("products")
      .select("id, sku, name, category, brand, barcode, base_price, material, width_mm, height_mm, depth_mm, colors, warranty_months, stock_mode, min_stock, is_active, description")
      .order("category")
      .order("name"),
    canCost ? supabase.from("product_costs").select("product_id, cost_price") : Promise.resolve({ data: [] }),
  ]);
  if (error) return new Response(error.message, { status: 500 });

  const cost = new Map(((costs.data ?? []) as { product_id: string; cost_price: number }[]).map((c) => [c.product_id, c.cost_price]));
  const cols = CSV_COLUMNS.filter((c) => canCost || c !== "cost_price");
  const lines = [cols.join(",")];
  for (const p of (products ?? []) as Record<string, unknown>[]) {
    lines.push(
      cols
        .map((c) => {
          if (c === "cost_price") return csvEscape(cost.get(p.id as string));
          if (c === "is_active") return p.is_active ? "1" : "0";
          return csvEscape(p[c]);
        })
        .join(","),
    );
  }

  const day = new Date().toISOString().slice(0, 10);
  return new Response("\uFEFF" + lines.join("\r\n") + "\r\n", {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="katalog-${day}.csv"`,
      "cache-control": "no-store",
    },
  });
}
