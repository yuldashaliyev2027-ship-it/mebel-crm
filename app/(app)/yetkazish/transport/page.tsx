import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { requireAnyPerm } from "@/lib/session";
import { can } from "@/lib/permissions";
import { VehicleForm } from "../VehicleForm";

export default async function VehiclesPage() {
  const { member } = await requireAnyPerm("deliveries.edit", "deliveries.view_all");
  const canEdit = can(member, "deliveries.edit");
  const supabase = await createClient();
  const { data: vehicles } = await supabase.from("vehicles").select("id, name, plate, capacity, is_own, is_active").order("name");

  return (
    <div className="max-w-3xl space-y-4">
      <div>
        <Link href="/yetkazish" className="text-sm text-slate-500 hover:text-brand-600">← Yetkazish</Link>
        <h1 className="text-2xl font-bold">Transport</h1>
        <p className="text-sm text-slate-600">O&apos;z mashinalaringiz va doimiy yollanadigan yuk tashuvchilar. Yetkazish rejalanganda tanlanadi.</p>
      </div>
      <section className="card space-y-3">
        {(vehicles ?? []).map((v) =>
          canEdit ? (
            <VehicleForm key={v.id} vehicle={v} />
          ) : (
            <p key={v.id} className={v.is_active ? "" : "text-slate-400"}>
              <b>{v.name}</b> {v.plate && `· ${v.plate}`} {v.capacity && `· ${v.capacity}`} · {v.is_own ? "o'zimizniki" : "yollanadi"}
            </p>
          ),
        )}
        {!vehicles?.length && <p className="text-sm text-slate-500">Hali transport qo&apos;shilmagan.</p>}
      </section>
      {canEdit && (
        <section className="card space-y-2">
          <h2 className="font-semibold">Transport qo&apos;shish</h2>
          <VehicleForm />
        </section>
      )}
    </div>
  );
}
