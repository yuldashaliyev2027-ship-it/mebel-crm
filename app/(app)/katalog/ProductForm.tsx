"use client";

import { useActionState, useState } from "react";
import { CATEGORIES } from "@/lib/orders";
import { saveProduct, type FormState } from "../zavodlar/actions";
import { formatNumber } from "@/lib/format";
import { STOCK_MODE_LABEL, type StockMode } from "@/lib/catalog";
import { MAX_PHOTO_BYTES } from "@/lib/production";
import { createClient } from "@/lib/supabase/client";

export type ProductValues = {
  name: string;
  category: string;
  base_price: number;
  factory_id: string | null;
  is_active: boolean;
  cost_price: number | null;
  sku?: string | null;
  barcode?: string | null;
  brand?: string | null;
  description?: string | null;
  material?: string | null;
  video_url?: string | null;
  width_mm?: number | null;
  height_mm?: number | null;
  depth_mm?: number | null;
  warranty_months?: number | null;
  colors?: string[];
  stock_mode?: StockMode;
  min_stock?: number;
};

export type Photo = { path: string; url: string | null };

const fmt = (n: number | null | undefined) => (n ? formatNumber(n) : "");
const num = (n: number | null | undefined) => (n == null ? "" : String(n));

export function ProductForm({
  productId,
  initial,
  factories,
  canCost,
  compact,
  categories = CATEGORIES,
  companyId,
  photos: initialPhotos = [],
}: {
  productId: string | null;
  initial?: ProductValues;
  factories: { id: string; name: string }[];
  canCost: boolean;
  compact?: boolean;
  categories?: string[];
  companyId?: string;
  photos?: Photo[];
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveProduct.bind(null, productId), {});
  const [mode, setMode] = useState<StockMode>(initial?.stock_mode ?? "made_to_order");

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
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="label" htmlFor="p_sku">SKU (artikul)</label>
              <input id="p_sku" name="sku" defaultValue={initial?.sku ?? ""} className="input uppercase" placeholder="Bo'sh qolsa avtomatik" />
            </div>
            <div>
              <label className="label" htmlFor="p_bar">Shtrix-kod</label>
              <input id="p_bar" name="barcode" inputMode="numeric" defaultValue={initial?.barcode ?? ""} className="input" />
            </div>
            <div>
              <label className="label" htmlFor="p_brand">Brend</label>
              <input id="p_brand" name="brand" defaultValue={initial?.brand ?? ""} className="input" />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-4">
            <div>
              <label className="label" htmlFor="p_w">Eni, mm</label>
              <input id="p_w" name="width_mm" inputMode="numeric" defaultValue={num(initial?.width_mm)} className="input" />
            </div>
            <div>
              <label className="label" htmlFor="p_h">Bo&apos;yi, mm</label>
              <input id="p_h" name="height_mm" inputMode="numeric" defaultValue={num(initial?.height_mm)} className="input" />
            </div>
            <div>
              <label className="label" htmlFor="p_d">Chuqurligi, mm</label>
              <input id="p_d" name="depth_mm" inputMode="numeric" defaultValue={num(initial?.depth_mm)} className="input" />
            </div>
            <div>
              <label className="label" htmlFor="p_war">Kafolat, oy</label>
              <input id="p_war" name="warranty_months" inputMode="numeric" defaultValue={num(initial?.warranty_months)} className="input" />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="p_mat">Material</label>
              <input id="p_mat" name="material" defaultValue={initial?.material ?? ""} className="input" placeholder="LDSP 18 mm, MDF fasad" />
            </div>
            <div>
              <label className="label" htmlFor="p_col">Ranglar (vergul bilan)</label>
              <input id="p_col" name="colors" defaultValue={initial?.colors?.join(", ") ?? ""} className="input" placeholder="Oq, Yong'oq, Kulrang" />
            </div>
          </div>

          <div>
            <label className="label" htmlFor="p_vid">Video havola</label>
            <input id="p_vid" name="video_url" type="url" defaultValue={initial?.video_url ?? ""} className="input" placeholder="https://youtube.com/..." />
          </div>
          <div>
            <label className="label" htmlFor="p_desc">Tavsif</label>
            <textarea id="p_desc" name="description" rows={3} defaultValue={initial?.description ?? ""} className="input" />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="p_mode">Sotuv usuli</label>
              <select id="p_mode" name="stock_mode" value={mode} onChange={(e) => setMode(e.target.value as StockMode)} className="input">
                {(Object.keys(STOCK_MODE_LABEL) as StockMode[]).map((k) => (
                  <option key={k} value={k}>{STOCK_MODE_LABEL[k]}</option>
                ))}
              </select>
            </div>
            <div className={mode === "stock" ? "" : "opacity-50"}>
              <label className="label" htmlFor="p_min">Minimal qoldiq (ogohlantirish)</label>
              <input id="p_min" name="min_stock" inputMode="numeric" defaultValue={num(initial?.min_stock ?? 0)} className="input" />
            </div>
          </div>

          {companyId && <PhotoField companyId={companyId} initial={initialPhotos} />}

          <label className="flex items-center gap-2 text-sm">
            <input type="hidden" name="is_active" value="off" />
            <input type="checkbox" name="is_active" value="on" defaultChecked={initial?.is_active ?? true} />
            Faol (buyurtma formasida chiqadi)
          </label>
        </>
      )}

      {state.error && <p className="text-sm text-red-600">{state.error}</p>}
      {state.saved && <p className="text-sm text-emerald-700">Saqlandi</p>}
      <button className="btn" disabled={pending}>{pending ? "Saqlanmoqda..." : productId ? "Saqlash" : "Qo'shish"}</button>
    </form>
  );
}

/** Rasmlar: brauzerdan to'g'ridan-to'g'ri storage'ga, formaga faqat yo'llar ketadi */
function PhotoField({ companyId, initial }: { companyId: string; initial: Photo[] }) {
  const [photos, setPhotos] = useState<Photo[]>(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function add(files: FileList | null) {
    if (!files?.length) return;
    setError(null);
    setBusy(true);
    const supabase = createClient();
    const added: Photo[] = [];
    for (const file of Array.from(files).slice(0, 10)) {
      if (file.size > MAX_PHOTO_BYTES) {
        setError(`${file.name}: 10 MB dan katta`);
        continue;
      }
      const ext = file.name.split(".").pop()?.toLowerCase() ?? "jpg";
      const path = `${companyId}/products/${crypto.randomUUID()}.${ext}`;
      const { error: upErr } = await supabase.storage.from("order-files").upload(path, file);
      if (upErr) {
        setError(`Rasm yuklanmadi: ${upErr.message}`);
        continue;
      }
      added.push({ path, url: URL.createObjectURL(file) });
    }
    setPhotos((p) => [...p, ...added]);
    setBusy(false);
  }

  return (
    <div>
      <span className="label">Rasmlar</span>
      {/* bo'sh ro'yxatni ham yuborish uchun belgi: server hammasini o'chirilgan deb tushunsin */}
      <input type="hidden" name="photos" value="" />
      <div className="flex flex-wrap gap-2">
        {photos.map((p, i) => (
          <div key={p.path} className="relative h-20 w-20 overflow-hidden rounded border border-slate-200 bg-slate-50">
            <input type="hidden" name="photos" value={p.path} />
            {p.url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={p.url} alt="" className="h-full w-full object-cover" />
            ) : (
              <span className="p-1 text-xs text-slate-400">rasm</span>
            )}
            {i === 0 && <span className="absolute bottom-0 left-0 bg-brand-600 px-1 text-[10px] text-white">asosiy</span>}
            <button
              type="button"
              onClick={() => setPhotos((list) => list.filter((x) => x.path !== p.path))}
              className="absolute right-0 top-0 bg-white/80 px-1 text-xs text-rose-600"
              aria-label="Rasmni olib tashlash"
            >
              ✕
            </button>
          </div>
        ))}
        <label className="flex h-20 w-20 cursor-pointer items-center justify-center rounded border border-dashed border-slate-300 text-xs text-slate-500 hover:border-brand-600">
          {busy ? "..." : "+ rasm"}
          <input type="file" accept="image/*" multiple className="hidden" disabled={busy} onChange={(e) => add(e.target.files)} />
        </label>
      </div>
      {error && <p className="mt-1 text-sm text-red-600">{error}</p>}
      <p className="mt-1 text-xs text-slate-500">Birinchi rasm asosiy bo&apos;ladi. O&apos;zgarish &quot;Saqlash&quot; bosilganda yoziladi.</p>
    </div>
  );
}
