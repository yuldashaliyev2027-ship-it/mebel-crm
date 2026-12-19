import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { requireAnyPerm } from "@/lib/session";
import { can } from "@/lib/permissions";
import type { ProductionStage } from "@/lib/production";
import type { OrderStatus } from "@/lib/orders";
import { ProductionBoard, type BoardOrder } from "./ProductionBoard";

export default async function ProductionPage({
  searchParams,
}: {
  searchParams: Promise<{ zavod?: string }>;
}) {
  const { member } = await requireAnyPerm("production.edit", "orders.view_all");
  const { zavod } = await searchParams;
  const supabase = await createClient();

  let query = supabase
    .from("production_board")
    .select("id, number, status, deadline, factory_due, factory_id, factory_name, current_stage, days_in_stage, factory_days_left, deadline_days_left, items_summary")
    .order("factory_due", { ascending: true, nullsFirst: false });
  if (zavod) query = query.eq("factory_id", zavod);

  const [{ data, error }, { data: factories }] = await Promise.all([
    query,
    supabase.from("factories").select("id, name").order("name"),
  ]);

  const orders: BoardOrder[] = (data ?? []).map((o) => ({
    ...o,
    status: o.status as OrderStatus,
    current_stage: o.current_stage as ProductionStage | null,
  }));
  const late = orders.filter((o) => (o.factory_days_left ?? 1) < 0 && o.current_stage !== "ready").length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Ishlab chiqarish</h1>
          <p className="text-sm text-slate-600">
            Zavodda {orders.length} ta buyurtma
            {late > 0 && <span className="font-medium text-rose-600"> · {late} tasi zavod muddatidan kechikdi</span>}
          </p>
        </div>
      </div>

      {(factories?.length ?? 0) > 1 && (
        <div className="flex flex-wrap gap-2">
          <Link
            href="/ishlab-chiqarish"
            className={`rounded-full px-3 py-1 text-sm ${!zavod ? "bg-ink text-white" : "border border-slate-300 bg-white"}`}
          >
            Barcha zavodlar
          </Link>
          {factories?.map((f) => (
            <Link
              key={f.id}
              href={`/ishlab-chiqarish?zavod=${f.id}`}
              className={`rounded-full px-3 py-1 text-sm ${zavod === f.id ? "bg-ink text-white" : "border border-slate-300 bg-white"}`}
            >
              {f.name}
            </Link>
          ))}
        </div>
      )}

      {error ? (
        <p className="text-sm text-red-600">{error.message}</p>
      ) : (
        <ProductionBoard orders={orders} canEdit={can(member, "production.edit")} />
      )}
    </div>
  );
}
