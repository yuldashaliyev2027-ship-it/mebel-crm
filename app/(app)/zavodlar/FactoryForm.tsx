"use client";

import Link from "next/link";
import { useActionState } from "react";
import { formatPhone } from "@/lib/leads";
import { saveFactory, type FormState } from "./actions";

export type FactoryValues = {
  name: string;
  contact_person: string | null;
  phone: string | null;
  city: string | null;
  avg_days: number | null;
  rating: number | null;
  notes: string | null;
};

export function FactoryForm({ factoryId, initial }: { factoryId: string | null; initial?: FactoryValues }) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveFactory.bind(null, factoryId), {});
  const v = initial;

  return (
    <form action={action} className="card space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="name">Zavod / sex nomi</label>
          <input id="name" name="name" required defaultValue={v?.name} className="input" />
        </div>
        <div>
          <label className="label" htmlFor="city">Shahar</label>
          <input id="city" name="city" defaultValue={v?.city ?? ""} className="input" placeholder="Toshkent, Samarqand..." />
        </div>
        <div>
          <label className="label" htmlFor="contact_person">Mas&apos;ul shaxs</label>
          <input id="contact_person" name="contact_person" defaultValue={v?.contact_person ?? ""} className="input" />
        </div>
        <div>
          <label className="label" htmlFor="phone">Telefon</label>
          <input id="phone" name="phone" type="tel" defaultValue={v?.phone ? formatPhone(v.phone) : ""} className="input" />
        </div>
        <div>
          <label className="label" htmlFor="avg_days">O&apos;rtacha tayyorlash muddati, kun</label>
          <input id="avg_days" name="avg_days" type="number" min={1} max={365} defaultValue={v?.avg_days ?? ""} className="input" />
        </div>
        <div>
          <label className="label" htmlFor="rating">Baho (sifat va muddatga rioya)</label>
          <select id="rating" name="rating" defaultValue={v?.rating ?? ""} className="input">
            <option value="">Baholanmagan</option>
            {[5, 4, 3, 2, 1].map((r) => (
              <option key={r} value={r}>{"★".repeat(r)}{"☆".repeat(5 - r)}</option>
            ))}
          </select>
        </div>
      </div>
      <div>
        <label className="label" htmlFor="notes">Shartlar va izoh</label>
        <textarea
          id="notes"
          name="notes"
          rows={3}
          defaultValue={v?.notes ?? ""}
          className="input"
          placeholder="To'lov sharti (50% avans), yetkazib beradimi, kafolat..."
        />
      </div>

      {state.error && <p className="text-sm text-red-600">{state.error}</p>}
      {state.saved && <p className="text-sm text-emerald-700">Saqlandi</p>}

      <div className="flex gap-2">
        <button className="btn" disabled={pending}>{pending ? "Saqlanmoqda..." : "Saqlash"}</button>
        <Link href="/zavodlar" className="btn-ghost">Bekor</Link>
      </div>
    </form>
  );
}
