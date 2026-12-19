import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requirePerm } from "@/lib/session";
import { EDITABLE, ORDER_STATUS, type OrderStatus } from "@/lib/orders";
import { OrderForm } from "../../OrderForm";
import { loadOrderFormData } from "../../catalog";

export default async function EditOrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { member, company } = await requirePerm("orders.edit");
  const supabase = await createClient();

  const [{ catalog, factories, canCost }, { data: order }, { data: items }] = await Promise.all([
    loadOrderFormData(member),
    supabase
      .from("orders")
      .select("id, number, status, lead_id, factory_id, deadline, delivery_address, notes, discount, customer:customers(id, full_name, phone)")
      .eq("id", id)
      .maybeSingle(),
    supabase
      .from("order_items")
      .select("id, product_id, title, width_mm, height_mm, depth_mm, material, color, qty, sale_price, sketch_url, notes, cost:order_item_costs(cost_price)")
      .eq("order_id", id)
      .order("id"),
  ]);
  if (!order) notFound();

  const status = order.status as OrderStatus;
  if (!EDITABLE.includes(status)) {
    return (
      <div className="card max-w-lg space-y-2">
        <p>
          Buyurtma &quot;{ORDER_STATUS[status].label}&quot; holatida — tarkibini o&apos;zgartirib bo&apos;lmaydi.
          Zavoddan qaytarib olib, keyin tahrirlang.
        </p>
        <Link href={`/buyurtmalar/${id}`} className="text-brand-600 hover:underline">Buyurtmaga qaytish</Link>
      </div>
    );
  }

  const one = <T,>(x: T | T[] | null): T | null => (Array.isArray(x) ? (x[0] ?? null) : x);
  const customer = one(order.customer as { id: string; full_name: string; phone: string } | null);

  return (
    <div className="max-w-4xl space-y-4">
      <h1 className="text-2xl font-bold">{order.number} — tahrirlash</h1>
      <OrderForm
        companyId={company.id}
        initial={{
          id: order.id,
          lead_id: order.lead_id,
          customer: { id: customer?.id, full_name: customer?.full_name, phone: customer?.phone },
          factory_id: order.factory_id,
          deadline: order.deadline,
          delivery_address: order.delivery_address,
          notes: order.notes,
          discount: order.discount,
          items: (items ?? []).map((i) => ({
            ...i,
            cost_price: one(i.cost as { cost_price: number } | { cost_price: number }[] | null)?.cost_price ?? null,
            cost: undefined,
          })),
        }}
        products={catalog}
        factories={factories}
        canCost={canCost}
      />
    </div>
  );
}
