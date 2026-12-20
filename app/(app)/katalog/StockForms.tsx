"use client";

import { useActionState, useState } from "react";
import { MOVE_ACTIONS } from "@/lib/catalog";
import { importProductsCsv, saveWarehouse, stockMove, stockTransfer, type StockState } from "./actions";

type Wh = { id: string; name: string };

function Result({ state }: { state: StockState }) {
  return (
    <>
      {state.ok && <p className="text-sm text-emerald-700">{state.ok}</p>}
      {state.error && <p className="whitespace-pre-line text-sm text-red-600">{state.error}</p>}
    </>
  );
}

export function StockMoveForm({ productId, warehouses, canCost }: { productId: string; warehouses: Wh[]; canCost: boolean }) {
  const [state, action, pending] = useActionState<StockState, FormData>(stockMove.bind(null, productId), {});
  const [kind, setKind] = useState<(typeof MOVE_ACTIONS)[number]["key"]>("in");
  const hint = MOVE_ACTIONS.find((a) => a.key === kind)?.hint;

  return (
    <form action={action} className="card space-y-3">
      <h2 className="font-semibold">Ombor harakati</h2>
      <div className="grid gap-3 sm:grid-cols-3">
        <div>
          <label className="label" htmlFor="m_kind">Amal</label>
          <select id="m_kind" name="kind" value={kind} onChange={(e) => setKind(e.target.value as typeof kind)} className="input">
            {MOVE_ACTIONS.map((a) => (
              <option key={a.key} value={a.key}>{a.label}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="m_wh">Ombor</label>
          <select id="m_wh" name="warehouse_id" className="input" defaultValue={warehouses[0]?.id}>
            {warehouses.map((w) => (
              <option key={w.id} value={w.id}>{w.name}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="m_qty">{kind === "adjust" ? "Sanalgan son" : "Soni"}</label>
          <input id="m_qty" name="qty" inputMode="numeric" required className="input" />
        </div>
        {kind === "in" && canCost && (
          <div>
            <label className="label" htmlFor="m_cost">Bir dona tannarxi</label>
            <input id="m_cost" name="unit_cost" inputMode="numeric" className="input" />
          </div>
        )}
        <div className={kind === "in" && canCost ? "sm:col-span-2" : "sm:col-span-3"}>
          <label className="label" htmlFor="m_note">Izoh</label>
          <input id="m_note" name="note" className="input" placeholder="Masalan: buyurtma raqami, brak sababi" />
        </div>
      </div>
      {hint && <p className="text-xs text-slate-500">{hint}</p>}
      <Result state={state} />
      <button className="btn" disabled={pending}>{pending ? "Yozilmoqda..." : "Yozish"}</button>
    </form>
  );
}

export function StockTransferForm({ productId, warehouses }: { productId: string; warehouses: Wh[] }) {
  const [state, action, pending] = useActionState<StockState, FormData>(stockTransfer.bind(null, productId), {});
  return (
    <form action={action} className="card space-y-3">
      <h2 className="font-semibold">Ombordan omborga ko&apos;chirish</h2>
      <div className="grid gap-3 sm:grid-cols-4">
        <div>
          <label className="label" htmlFor="t_from">Qayerdan</label>
          <select id="t_from" name="from" className="input" defaultValue={warehouses[0]?.id}>
            {warehouses.map((w) => (
              <option key={w.id} value={w.id}>{w.name}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="t_to">Qayerga</label>
          <select id="t_to" name="to" className="input" defaultValue={warehouses[1]?.id}>
            {warehouses.map((w) => (
              <option key={w.id} value={w.id}>{w.name}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="t_qty">Soni</label>
          <input id="t_qty" name="qty" inputMode="numeric" required className="input" />
        </div>
        <div>
          <label className="label" htmlFor="t_note">Izoh</label>
          <input id="t_note" name="note" className="input" />
        </div>
      </div>
      <Result state={state} />
      <button className="btn" disabled={pending}>{pending ? "Ko'chirilmoqda..." : "Ko'chirish"}</button>
    </form>
  );
}

export function WarehouseForm({ warehouse }: { warehouse?: { id: string; name: string; address: string | null; is_active: boolean } }) {
  const [state, action, pending] = useActionState<StockState, FormData>(saveWarehouse.bind(null, warehouse?.id ?? null), {});
  return (
    <form action={action} className={warehouse ? "flex flex-wrap items-end gap-2" : "card space-y-3"}>
      {!warehouse && <h2 className="font-semibold">Ombor qo&apos;shish</h2>}
      <div className={warehouse ? "flex flex-wrap items-end gap-2" : "grid gap-3 sm:grid-cols-2"}>
        <div>
          {!warehouse && <label className="label" htmlFor="w_name">Nomi</label>}
          <input id={warehouse ? undefined : "w_name"} name="name" required defaultValue={warehouse?.name} className="input" placeholder="Ko'rgazma zali" aria-label="Ombor nomi" />
        </div>
        <div>
          {!warehouse && <label className="label" htmlFor="w_addr">Manzil</label>}
          <input id={warehouse ? undefined : "w_addr"} name="address" defaultValue={warehouse?.address ?? ""} className="input" placeholder="Manzil" aria-label="Manzil" />
        </div>
        {warehouse && (
          <label className="flex items-center gap-1 text-sm">
            <input type="hidden" name="is_active" value="off" />
            <input type="checkbox" name="is_active" value="on" defaultChecked={warehouse.is_active} />
            faol
          </label>
        )}
      </div>
      <button className={warehouse ? "btn-ghost" : "btn"} disabled={pending}>{pending ? "..." : warehouse ? "Saqlash" : "Qo'shish"}</button>
      <Result state={state} />
    </form>
  );
}

export function ImportCsvForm() {
  const [state, action, pending] = useActionState<StockState, FormData>(importProductsCsv, {});
  return (
    <form action={action} className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <input type="file" name="file" accept=".csv,text/csv" required className="text-sm" />
        <button className="btn" disabled={pending}>{pending ? "Yuklanmoqda..." : "Import"}</button>
      </div>
      <p className="text-xs text-slate-500">
        SKU bo&apos;yicha: bor bo&apos;lsa yangilanadi, yo&apos;q bo&apos;lsa qo&apos;shiladi. Bo&apos;sh katak o&apos;zgartirmaydi. Namuna uchun avval eksport qiling.
      </p>
      <Result state={state} />
    </form>
  );
}
