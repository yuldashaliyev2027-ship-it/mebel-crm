"use client";

import { useActionState, useState } from "react";
import { saveCompany, saveLists, saveSales, type SettingsState } from "./actions";
import { formatNumber } from "@/lib/format";

function Status({ s }: { s: SettingsState }) {
  if (s.error) return <p className="rounded-lg bg-rose-50 p-2 text-sm text-rose-800">{s.error}</p>;
  if (s.ok) return <p className="text-sm text-emerald-700">✓ {s.ok}</p>;
  return null;
}

const fmt = (n: number | null) => (n ? formatNumber(n) : "");

export function CompanyForm({ v, readOnly }: { v: { name: string; phone: string; address: string }; readOnly: boolean }) {
  const [state, action, pending] = useActionState<SettingsState, FormData>(saveCompany, {});
  return (
    <form action={action} className="space-y-4">
      <fieldset disabled={readOnly} className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label className="label" htmlFor="name">Kompaniya nomi</label>
          <input id="name" name="name" required defaultValue={v.name} className="input" />
        </div>
        <div>
          <label className="label" htmlFor="phone">Telefon</label>
          <input id="phone" name="phone" type="tel" defaultValue={v.phone} className="input" placeholder="90 123 45 67" />
        </div>
        <div>
          <label className="label" htmlFor="address">Manzil (showroom / ofis)</label>
          <input id="address" name="address" defaultValue={v.address} className="input" placeholder="Toshkent, Chilonzor..." />
        </div>
      </fieldset>
      {!readOnly && (
        <div className="flex items-center gap-3">
          <button className="btn" disabled={pending}>{pending ? "Saqlanmoqda..." : "Saqlash"}</button>
          <Status s={state} />
        </div>
      )}
    </form>
  );
}

export function SalesForm({ v, readOnly }: { v: { prefix: string; target: number | null }; readOnly: boolean }) {
  const [state, action, pending] = useActionState<SettingsState, FormData>(saveSales, {});
  const [prefix, setPrefix] = useState(v.prefix);
  return (
    <form action={action} className="space-y-4">
      <fieldset disabled={readOnly} className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="order_prefix">Buyurtma raqami prefiksi</label>
          <input
            id="order_prefix" name="order_prefix" maxLength={6} value={prefix}
            onChange={(e) => setPrefix(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))}
            className="input font-mono uppercase"
          />
          <p className="mt-1 text-xs text-slate-500">
            Keyingi buyurtma: <b className="font-mono">{prefix || "MB"}-{new Date().getFullYear()}-0001</b> ko&apos;rinishida.
            Eski raqamlar o&apos;zgarmaydi.
          </p>
        </div>
        <div>
          <label className="label" htmlFor="monthly_target">Oylik tushum rejasi (so&apos;m)</label>
          <input id="monthly_target" name="monthly_target" inputMode="numeric" defaultValue={fmt(v.target)} className="input" placeholder="300 000 000" />
          <p className="mt-1 text-xs text-slate-500">Dashboard&apos;da bajarilish foizi va prognoz shunga qarab chiqadi.</p>
        </div>
      </fieldset>
      {!readOnly && (
        <div className="flex items-center gap-3">
          <button className="btn" disabled={pending}>{pending ? "Saqlanmoqda..." : "Saqlash"}</button>
          <Status s={state} />
        </div>
      )}
    </form>
  );
}

export function ListsForm({ v, readOnly }: { v: { categories: string[]; reasons: string[] }; readOnly: boolean }) {
  const [state, action, pending] = useActionState<SettingsState, FormData>(saveLists, {});
  return (
    <form action={action} className="space-y-4">
      <fieldset disabled={readOnly} className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="product_categories">Mahsulot kategoriyalari</label>
          <textarea id="product_categories" name="product_categories" rows={8} defaultValue={v.categories.join("\n")} className="input" />
          <p className="mt-1 text-xs text-slate-500">Har qatorga bittadan. Katalogda shu ro&apos;yxat chiqadi.</p>
        </div>
        <div>
          <label className="label" htmlFor="lost_reasons">Lid yo&apos;qotish sabablari</label>
          <textarea id="lost_reasons" name="lost_reasons" rows={8} defaultValue={v.reasons.join("\n")} className="input" />
          <p className="mt-1 text-xs text-slate-500">Lid &quot;Yo&apos;qotildi&quot;ga o&apos;tganda tez tanlash uchun.</p>
        </div>
      </fieldset>
      {!readOnly && (
        <div className="flex items-center gap-3">
          <button className="btn" disabled={pending}>{pending ? "Saqlanmoqda..." : "Saqlash"}</button>
          <Status s={state} />
        </div>
      )}
    </form>
  );
}
