import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { requireAnyPerm } from "@/lib/session";
import { can } from "@/lib/permissions";
import { formatPhone } from "@/lib/leads";

export default async function FactoriesPage() {
  const { member } = await requireAnyPerm("factories.view", "factories.edit");
  const supabase = await createClient();

  const [{ data: factories }, { data: active }] = await Promise.all([
    supabase.from("factories").select("id, name, contact_person, phone, city, avg_days, rating").order("name"),
    supabase
      .from("orders")
      .select("factory_id, status")
      .in("status", ["sent_to_factory", "in_production", "quality_check", "ready"])
      .not("factory_id", "is", null),
  ]);

  const count = new Map<string, number>();
  active?.forEach((o) => count.set(o.factory_id, (count.get(o.factory_id) ?? 0) + 1));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Zavodlar</h1>
        <div className="flex gap-2">
          <Link href="/katalog" className="btn-ghost">Mahsulot katalogi</Link>
          {can(member, "factories.edit") && <Link href="/zavodlar/yangi" className="btn">+ Zavod qo&apos;shish</Link>}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {factories?.map((f) => (
          <Link key={f.id} href={`/zavodlar/${f.id}`} className="card block space-y-1 hover:border-brand-600">
            <div className="flex items-start justify-between gap-2">
              <h2 className="font-semibold">{f.name}</h2>
              {f.rating && <span className="text-sm text-amber-500">{"★".repeat(f.rating)}</span>}
            </div>
            <p className="text-sm text-slate-600">
              {[f.city, f.contact_person, f.phone && formatPhone(f.phone)].filter(Boolean).join(" · ") || "—"}
            </p>
            <p className="text-sm">
              Ishda: <b>{count.get(f.id) ?? 0}</b> buyurtma
              {f.avg_days && <span className="text-slate-500"> · o&apos;rtacha {f.avg_days} kun</span>}
            </p>
          </Link>
        ))}
      </div>
      {!factories?.length && (
        <div className="card text-sm text-slate-600">
          Hali zavod qo&apos;shilmagan. Ishlaydigan sex va zavodlaringizni kiriting — buyurtmani shu yerdan yuborasiz.
        </div>
      )}
    </div>
  );
}
