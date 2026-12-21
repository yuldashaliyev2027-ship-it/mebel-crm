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

  const [{ data: f }, { data: orders }, { data: products }, { data: sc }] = await Promise.all([
    supabase
      .from("factories")
      .select("id, name, contact_person, phone, city, avg_days, rating, notes, portal_token, portal_expires_at")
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
    supabase
      .from("factory_scorecard")
      .select("done, on_time, with_due, on_time_pct, avg_days, avg_delay_days, reworked, rework_pct, active, overdue_now, score")
      .eq("factory_id", id)
      .maybeSingle(),
  ]);
  if (!f) notFound();

  return (
    <div className="max-w-5xl space-y-4">
      <h1 className="text-2xl font-bold">{f.name}</h1>
      {sc && <Scorecard sc={sc} />}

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

          <PortalLink factoryId={f.id} factoryName={f.name} token={f.portal_token} expiresAt={f.portal_expires_at} canEdit={can(member, "factories.edit")} />
        </aside>
      </div>
    </div>
  );
}

type Sc = {
  done: number;
  on_time: number;
  with_due: number;
  on_time_pct: number | null;
  avg_days: number | null;
  avg_delay_days: number | null;
  reworked: number;
  rework_pct: number | null;
  active: number;
  overdue_now: number;
  score: number | null;
};

function Scorecard({ sc }: { sc: Sc }) {
  const tile = (label: string, value: string, tone = "", hint?: string) => (
    <div className="rounded-lg bg-slate-50 p-3">
      <div className="text-xs text-slate-500">{label}</div>
      <div className={`text-lg font-bold ${tone}`}>{value}</div>
      {hint && <div className="text-xs text-slate-500">{hint}</div>}
    </div>
  );
  const scoreTone = sc.score === null ? "text-slate-400" : sc.score >= 75 ? "text-emerald-700" : sc.score >= 50 ? "text-amber-700" : "text-rose-700";
  return (
    <section className="card space-y-2">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {tile("Reyting ball", sc.score === null ? "—" : `${sc.score}/100`, scoreTone, sc.score === null ? "kamida 3 ta bajarilgan buyurtma kerak" : undefined)}
        {tile("Muddatida", sc.on_time_pct === null ? "—" : `${sc.on_time_pct}%`, sc.on_time_pct !== null && sc.on_time_pct < 70 ? "text-rose-700" : "", `${sc.on_time} / ${sc.with_due}`)}
        {tile("O'rtacha tayyorlash", sc.avg_days === null ? "—" : `${sc.avg_days} kun`)}
        {tile("Qayta ishlash", sc.rework_pct === null ? "—" : `${sc.rework_pct}%`, sc.reworked ? "text-amber-700" : "", "sifat nazoratidan qaytgan")}
        {tile("Hozir ishda", String(sc.active), sc.overdue_now ? "text-rose-700" : "", sc.overdue_now ? `${sc.overdue_now} tasi kechikkan` : undefined)}
      </div>
      <p className="text-xs text-slate-500">
        Ball: muddatida bajarish 50%, sifat (qayta ishlashsiz) 30%, sizning bahoyingiz 20%.
        {sc.avg_delay_days ? ` Kechikkanda o'rtacha ${sc.avg_delay_days} kun kech.` : ""}
      </p>
    </section>
  );
}
