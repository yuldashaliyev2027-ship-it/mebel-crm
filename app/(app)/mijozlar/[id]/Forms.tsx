"use client";

import { useActionState } from "react";
import { mergeCustomerByPhone, updateCustomer, type CustomerFormState } from "../actions";

export function CustomerEditForm({
  customerId,
  initial,
}: {
  customerId: string;
  initial: { full_name: string; address: string | null; notes: string | null };
}) {
  const [state, action, pending] = useActionState<CustomerFormState, FormData>(
    updateCustomer.bind(null, customerId),
    {},
  );
  return (
    <form action={action} className="card space-y-3">
      <h2 className="font-semibold">Mijoz ma&apos;lumotlari</h2>
      <div>
        <label className="label" htmlFor="c_name">Ism</label>
        <input id="c_name" name="full_name" defaultValue={initial.full_name} required className="input" />
      </div>
      <div>
        <label className="label" htmlFor="c_addr">Manzil</label>
        <input id="c_addr" name="address" defaultValue={initial.address ?? ""} className="input" placeholder="Viloyat, tuman, ko'cha, uy" />
      </div>
      <div>
        <label className="label" htmlFor="c_notes">Izoh</label>
        <textarea id="c_notes" name="notes" defaultValue={initial.notes ?? ""} rows={3} className="input" />
      </div>
      {state.error && <p className="text-sm text-red-600">{state.error}</p>}
      {state.ok && <p className="text-sm text-emerald-700">Saqlandi</p>}
      <button className="btn w-full" disabled={pending}>{pending ? "Saqlanmoqda..." : "Saqlash"}</button>
    </form>
  );
}

export function MergeCustomerForm({ customerId }: { customerId: string }) {
  const [state, action, pending] = useActionState<CustomerFormState, FormData>(
    mergeCustomerByPhone.bind(null, customerId),
    {},
  );
  return (
    <form action={action} className="card space-y-3">
      <h2 className="font-semibold">Dublikat kartani qo&apos;shish</h2>
      <p className="text-sm text-slate-600">
        Shu mijoz boshqa raqam bilan ham yozilgan bo&apos;lsa, o&apos;sha raqamni kiriting. Uning buyurtma va lidlari shu
        kartaga ko&apos;chadi, hech narsa o&apos;chmaydi.
      </p>
      <input name="phone" required className="input" placeholder="90 123 45 67" inputMode="tel" />
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="confirm" /> Ha, bu bitta odam
      </label>
      {state.error && <p className="text-sm text-red-600">{state.error}</p>}
      {state.ok && <p className="text-sm text-emerald-700">Birlashtirildi</p>}
      <button className="btn-ghost w-full" disabled={pending}>{pending ? "Birlashtirilmoqda..." : "Birlashtirish"}</button>
    </form>
  );
}
