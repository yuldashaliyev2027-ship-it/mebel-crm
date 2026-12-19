import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireAnyPerm } from "@/lib/session";
import { can } from "@/lib/permissions";
import { formatPhone, formatSum } from "@/lib/leads";
import { ORDER_STATUS, type OrderStatus } from "@/lib/orders";
import { FactoryForm } from "../FactoryForm";
import { PortalLink } from "./PortalLink";

export default async function FactoryPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { member } = await requireAnyPerm("factories.view", "factories.edit");
  const supabase = await createClient();

  const [{ data: f }, { data: orders }, { data: products }] = await Promise.all([
    supabase
      .from("factories")
      .select("id, name, contact_person, phone, city, avg_days, rating, notes, portal_token")
      .eq("id", id)
      .maybeSingle(),
    supabase
      .from("orders")
      .select("id, number, status, deadline")
      .eq("factory_id", id)
      .not("status", "in", "(closed,cancelled)")
      .order("deadline", { ascending: true, nullsFirst: false })
      .limit(50),
    supabase.from("products").select("id, name, category, base_price").eq("factory_id", id).order("name"),
  ]);
  if (!f) notFound();

  return (
    <div className="max-w-5xl space-y-4">
      <Link href="/zavodlar" className="text-sm text-brand-600 hover:underline">← Zavodlar</Link>
      <h1 className="text-2xl font-bold">{f.name}</h1>

      <div className="grid gap-4 lg:grid-cols-5">
        <div className="lg:col-span-3">
          {can(member, "factories.edit") ? (
            <FactoryForm
              factoryId={f.id}
              initial={{
                name: f.name,
                contact_person: f.contact_person,
                phone: f.phone,
                city: f.city,
                avg_days: f.avg_days,
                rating: f.rating,
                notes: f.notes,
              }}
            />
          ) : (
            <div className="card space-y-1 text-sm">
              <p>{f.contact_person} {f.phone && <>· {formatPhone(f.phone)}</>}</p>
              <p>{f.city}</p>
              {f.notes && <p className="whitespace-pre-wrap text-slate-600">{f.notes}</p>}
            </div>
          )}
        </div>

        <aside className="space-y-4 lg:col-span-2">
          <section className="card">
            <h2 className="mb-2 font-semibold">Faol buyurtmalar ({orders?.length ?? 0})</h2>
            <ul className="divide-y divide-slate-100 text-sm">
              {orders?.map((o) => (
                <li key={o.id} className="flex items-center justify-between py-2">
                  <Link href={`/buyurtmalar/${o.id}`} className="text-brand-600 hover:underline">{o.number}</Link>
                  <span className="text-xs">
                    {ORDER_STATUS[o.status as OrderStatus].label}
                    {o.deadline && <span className="text-slate-500"> · {o.deadline}</span>}
                  </span>
                </li>
              ))}
            </ul>
            {!orders?.length && <p className="text-sm text-slate-500">Hozir ishda buyurtma yo&apos;q.</p>}
          </section>

          <section className="card">
            <h2 className="mb-2 font-semibold">Mahsulotlari</h2>
            <ul className="space-y-1 text-sm">
              {products?.map((p) => (
                <li key={p.id} className="flex justify-between gap-2">
                  <Link href={`/katalog/${p.id}`} className="hover:text-brand-600">{p.name}</Link>
                  <span className="text-slate-500">{formatSum(p.base_price)}</span>
                </li>
              ))}
            </ul>
            {!products?.length && <p className="text-sm text-slate-500">Katalogda bu zavod mahsuloti yo&apos;q.</p>}
          </section>

          <PortalLink factoryId={f.id} factoryName={f.name} token={f.portal_token} canEdit={can(member, "factories.edit")} />
        </aside>
      </div>
    </div>
  );
}
