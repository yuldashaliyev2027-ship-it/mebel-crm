import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { requirePerm } from "@/lib/session";
import { OrderForm } from "../OrderForm";
import { loadOrderFormData } from "../catalog";
import type { OrderItemInput } from "@/lib/orders";
import { formatSum } from "@/lib/leads";

type ExtOrder = {
  source?: string;
  no?: string | null;
  items?: { title: string; qty: number; price: number; color: string | null; options: string | null }[];
  total?: number | null;
  advance?: number | null;
  region?: string | null;
  address?: string | null;
};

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
      ? supabase.from("leads").select("id, is_test, full_name, phone, interest, stage, customer_id, external_data").eq("id", lid).maybeSingle()
      : Promise.resolve({ data: null }),
    mijoz
      ? supabase.from("customers").select("id, is_test, full_name, phone, address").eq("id", mijoz).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  const lead = leadRes.data;
  const cust = custRes.data;
  if (lead?.is_test || cust?.is_test) {
    return <p className="card text-amber-900" role="alert">TEST yozuvidan haqiqiy buyurtma ochilmaydi.</p>;
  }

  // Tashqi buyurtma (Mebel Market) bo'lsa — mahsulotlar katalog bilan moslanib formaga tushadi
  const ext = (lead?.external_data ?? null) as ExtOrder | null;
  const norm = (x: string) => x.toLowerCase().replace(/\s+/g, " ").trim();
  const extItems: OrderItemInput[] = (ext?.items ?? []).map((it) => {
    const p = catalog.find((c) => norm(c.name) === norm(it.title))
      ?? catalog.find((c) => norm(it.title).includes(norm(c.name)) || norm(c.name).includes(norm(it.title)));
    return {
      product_id: p?.id ?? null,
      title: p?.name ?? it.title,
      qty: it.qty,
      sale_price: it.price,
      cost_price: p?.cost_price ?? null,
      color: it.color,
      notes: it.options && !it.color ? it.options : null,
    };
  });
  const extAddress = [ext?.region, ext?.address].filter(Boolean).join(", ") || null;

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
      {ext?.items?.length ? (
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          <p className="font-medium">
            🛒 {ext.source === "zayd_market" ? "Mebel Market" : "Saytdagi"} buyurtma{ext.no ? ` №${ext.no}` : ""} dan to&apos;ldirildi
          </p>
          <p>
            Mahsulotlar, narx va manzil saytdagidek qo&apos;yildi — o&apos;lcham va rangni mijoz bilan aniqlab, tekshirib saqlang.
            {extItems.some((i) => !i.product_id) && " Katalogda topilmagan mahsulotga zavod narxini qo'lda kiriting."}
          </p>
          {ext.advance ? (
            <p className="mt-1">
              Avans: <b>{formatSum(ext.advance)}</b> — &quot;kutilayotgan avans&quot; sifatida saqlanadi, kassaga avtomatik
              yozilmaydi. Pul tushganini tekshirib, buyurtma kartasida &quot;Avansni tasdiqlash&quot;ni bosing.
            </p>
          ) : null}
        </div>
      ) : null}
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
          delivery_address: cust?.address ?? extAddress,
          items: extItems,
          expected_advance: ext?.advance ?? null,
          notes: ext?.no
            ? `Mebel Market buyurtmasi №${ext.no}${ext.advance ? ` · avans ${formatSum(ext.advance)}` : ""}`
            : undefined,
        }}
        products={catalog}
        factories={factories}
        canCost={canCost}
      />
    </div>
  );
}
