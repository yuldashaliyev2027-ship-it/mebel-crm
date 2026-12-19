import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requirePerm } from "@/lib/session";
import { can } from "@/lib/permissions";
import { ProductForm } from "../ProductForm";
import { companyLists } from "@/lib/settings";

export default async function ProductPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { member, company } = await requirePerm("factories.edit");
  const canCost = can(member, "costs.view");
  const supabase = await createClient();

  const [{ data: p }, cost, { data: factories }] = await Promise.all([
    supabase.from("products").select("id, name, category, base_price, factory_id, is_active").eq("id", id).maybeSingle(),
    canCost
      ? supabase.from("product_costs").select("cost_price").eq("product_id", id).maybeSingle()
      : Promise.resolve({ data: null }),
    supabase.from("factories").select("id, name").order("name"),
  ]);
  if (!p) notFound();

  return (
    <div className="max-w-2xl space-y-4">
      <Link href="/katalog" className="text-sm text-brand-600 hover:underline">← Katalog</Link>
      <h1 className="text-2xl font-bold">{p.name}</h1>
      <ProductForm
        productId={p.id}
        initial={{ ...p, cost_price: (cost.data as { cost_price: number } | null)?.cost_price ?? null }}
        factories={factories ?? []}
        canCost={canCost}
        categories={(await companyLists(supabase, company.id)).categories}
      />
    </div>
  );
}
