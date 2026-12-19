"use client";

import { useActionState } from "react";
import { CATEGORIES } from "@/lib/orders";
import { saveProduct, type FormState } from "../zavodlar/actions";
import { formatNumber } from "@/lib/format";

export type ProductValues = {
  name: string;
  category: string;
  base_price: number;
  factory_id: string | null;
  is_active: boolean;
  cost_price: number | null;
};

const fmt = (n: number | null | undefined) => (n ? formatNumber(n) : "");

export function ProductForm({
  productId,
  initial,
  factories,
  canCost,
  compact,
  categories = CATEGORIES,
}: {
  productId: string | null;
  initial?: ProductValues;
  factories: { id: string; name: string }[];
  canCost: boolean;
  compact?: boolean;
  categories?: string[];
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveProduct.bind(null, productId), {});

  return (
    <form action={action} className="card space-y-3">
      {compact && <h2 className="font-semibold">Mahsulot qo&apos;shish</h2>}
      <div className={`grid gap-3 ${compact ? "sm:grid-cols-6" : "sm:grid-cols-2"}`}>
        <div className={compact ? "sm:col-span-2" : ""}>
          <label className="label" htmlFor="p_name">Nomi</label>
          <input id="p_name" name="name" required defaultValue={initial?.name} className="input" placeholder="Oshxona «Milano» 3 m" />
        </div>
        <div>
          <label className="label" htmlFor="p_cat">Turi</label>
          <select id="p_cat" name="category" defaultValue={initial?.category ?? "Oshxona"} className="input">
            {(initial?.category && !categories.includes(initial.category) ? [...categories, initial.category] : categories).map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="p_factory">Zavod</label>
          <select id="p_factory" name="factory_id" defaultValue={initial?.factory_id ?? ""} className="input">
            <option value="">—</option>
            {factories.map((f) => (
              <option key={f.id} value={f.id}>{f.name}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="p_price">Sotuv narxi</label>
          <input id="p_price" name="base_price" inputMode="numeric" defaultValue={fmt(initial?.base_price)} className="input" />
        </div>
        {canCost && (
          <div>
            <label className="label" htmlFor="p_cost">Zavod narxi</label>
            <input id="p_cost" name="cost_price" inputMode="numeric" defaultValue={fmt(initial?.cost_price)} className="input" />
          </div>
        )}
      </div>

      {!compact && (
        <label className="flex items-center gap-2 text-sm">
          <input type="hidden" name="is_active" value="off" />
          <input type="checkbox" name="is_active" value="on" defaultChecked={initial?.is_active ?? true} />
          Faol (buyurtma formasida chiqadi)
        </label>
      )}

      {state.error && <p className="text-sm text-red-600">{state.error}</p>}
      {state.saved && <p className="text-sm text-emerald-700">Saqlandi</p>}
      <button className="btn" disabled={pending}>{pending ? "Saqlanmoqda..." : productId ? "Saqlash" : "Qo'shish"}</button>
    </form>
  );
}
