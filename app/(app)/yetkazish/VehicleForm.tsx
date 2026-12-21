"use client";

import { useActionState } from "react";
import { saveVehicle, type VehicleState } from "./actions";

type V = { id: string; name: string; plate: string | null; capacity: string | null; is_own: boolean; is_active: boolean };

export function VehicleForm({ vehicle }: { vehicle?: V }) {
  const [state, action, pending] = useActionState<VehicleState, FormData>(saveVehicle.bind(null, vehicle?.id ?? null), {});
  return (
    <form action={action} className="flex flex-wrap items-end gap-2">
      <input name="name" required defaultValue={vehicle?.name} className="input max-w-[12rem]" placeholder="Isuzu, Damas, Labo..." aria-label="Nomi" />
      <input name="plate" defaultValue={vehicle?.plate ?? ""} className="input max-w-[9rem] uppercase" placeholder="01 A 123 BC" aria-label="Davlat raqami" />
      <input name="capacity" defaultValue={vehicle?.capacity ?? ""} className="input max-w-[10rem]" placeholder="Sig'imi: 3 t, 16 m³" aria-label="Sig'imi" />
      <select name="is_own" defaultValue={vehicle && !vehicle.is_own ? "hired" : "own"} className="input max-w-[9rem]" aria-label="Egalik">
        <option value="own">O&apos;zimizniki</option>
        <option value="hired">Yollanadi</option>
      </select>
      {vehicle && (
        <label className="flex items-center gap-1 text-sm">
          <input type="hidden" name="is_active" value="off" />
          <input type="checkbox" name="is_active" value="on" defaultChecked={vehicle.is_active} />
          faol
        </label>
      )}
      <button className={vehicle ? "btn-ghost" : "btn"} disabled={pending}>{pending ? "..." : vehicle ? "Saqlash" : "Qo'shish"}</button>
      {state.ok && <span className="text-sm text-emerald-700">{state.ok}</span>}
      {state.error && <span className="text-sm text-red-600">{state.error}</span>}
    </form>
  );
}
