import "server-only";
import { createClient } from "@/lib/supabase/server";
import { can } from "@/lib/permissions";
import type { Member } from "@/lib/session";
import type { CatalogProduct } from "./OrderForm";

/** Buyurtma formasi uchun katalog, zavodlar va tannarx (ruxsatga qarab) */
export async function loadOrderFormData(member: Member) {
  const supabase = await createClient();
  const canCost = can(member, "costs.view");
  const canFactory = can(member, "factories.view") || can(member, "factories.edit");

  const [{ data: products }, costs, factories] = await Promise.all([
    supabase
      .from("products")
      .select("id, name, category, base_price, factory_id")
      .eq("is_active", true)
      .order("name"),
    canCost
      ? supabase.from("product_costs").select("product_id, cost_price")
      : Promise.resolve({ data: [] as { product_id: string; cost_price: number }[] }),
    canFactory
      ? supabase.from("factories").select("id, name").order("name")
      : Promise.resolve({ data: null }),
  ]);

  const costMap = new Map((costs.data ?? []).map((c) => [c.product_id, c.cost_price]));
  const catalog: CatalogProduct[] = (products ?? []).map((p) => ({
    ...p,
    cost_price: costMap.get(p.id) ?? null,
  }));

  return { catalog, factories: factories.data as { id: string; name: string }[] | null, canCost };
}
