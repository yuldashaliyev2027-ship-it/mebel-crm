import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { requirePerm } from "@/lib/session";
import { OrderForm } from "../OrderForm";
import { loadOrderFormData } from "../catalog";

export default async function NewOrderPage({
  searchParams,
}: {
  searchParams: Promise<{ lid?: string; mijoz?: string }>;
}) {
  const { member, company } = await requirePerm("orders.edit");
  const { lid, mijoz } = await searchParams;
  const supabase = await createClient();

  const [{ catalog, factories, canCost }, leadRes, custRes] = await Promise.all([
    loadOrderFormData(member),
    lid
      ? supabase.from("leads").select("id, full_name, phone, interest, stage, customer_id").eq("id", lid).maybeSingle()
      : Promise.resolve({ data: null }),
    mijoz
      ? supabase.from("customers").select("id, full_name, phone, address").eq("id", mijoz).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  const lead = leadRes.data;
  const cust = custRes.data;

  if (lid && !lead) {
    return (
      <div className="card max-w-lg space-y-2">
        <p>Lid topilmadi yoki uni ko&apos;rishga ruxsatingiz yo&apos;q.</p>
        <Link href="/buyurtmalar/yangi" className="text-brand-600 hover:underline">Lidsiz buyurtma ochish</Link>
      </div>
    );
  }
  if (lead && !lead.phone) {
    return (
      <div className="card max-w-lg space-y-2">
        <p>Buyurtma ochish uchun lidga telefon raqami kiriting.</p>
        <Link href={`/lidlar/${lead.id}`} className="text-brand-600 hover:underline">Lidni ochish</Link>
      </div>
    );
  }

  return (
    <div className="max-w-4xl space-y-4">
      <h1 className="text-2xl font-bold">Yangi buyurtma</h1>
      <OrderForm
        companyId={company.id}
        lead={lead ? { id: lead.id, full_name: lead.full_name, phone: lead.phone, interest: lead.interest } : null}
        initial={{
          lead_id: lead?.id ?? null,
          customer: cust
            ? { id: cust.id, full_name: cust.full_name, phone: cust.phone }
            : lead?.customer_id
              ? { id: lead.customer_id, full_name: lead.full_name, phone: lead.phone ?? "" }
              : { full_name: "", phone: "" },
          delivery_address: cust?.address ?? null,
          items: [],
        }}
        products={catalog}
        factories={factories}
        canCost={canCost}
      />
    </div>
  );
}
