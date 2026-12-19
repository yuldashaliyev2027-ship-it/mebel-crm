"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { formatPhone, formatSum, parseSum } from "@/lib/leads";
import type { OrderInput, OrderItemInput } from "@/lib/orders";
import { MIN_COST } from "@/lib/orders";
import { saveOrder } from "./actions";
import { formatNumber } from "@/lib/format";

export type CatalogProduct = {
  id: string;
  name: string;
  category: string;
  base_price: number;
  factory_id: string | null;
  cost_price: number | null;
};

type Row = OrderItemInput & { key: string; uploading?: boolean };

const newRow = (): Row => ({
  key: Math.random().toString(36).slice(2),
  title: "",
  qty: 1,
  sale_price: 0,
  cost_price: null,
});

/** "1 500 000" ko'rinishida yoziladigan summa maydoni */
function MoneyInput({
  value,
  onChange,
  id,
  placeholder,
}: {
  value: number | null | undefined;
  onChange: (n: number | null) => void;
  id?: string;
  placeholder?: string;
}) {
  const [text, setText] = useState(value ? formatNumber(value) : "");
  return (
    <input
      id={id}
      inputMode="numeric"
      className="input"
      placeholder={placeholder}
      value={text}
      onChange={(e) => {
        setText(e.target.value);
        onChange(parseSum(e.target.value));
      }}
      onBlur={() => {
        const n = parseSum(text);
        setText(n ? formatNumber(n) : "");
      }}
    />
  );
}

export function OrderForm({
  companyId,
  initial,
  lead,
  products,
  factories,
  canCost,
}: {
  companyId: string;
  initial: OrderInput;
  /** Liddan ochilganda: mijoz ma'lumoti liddan olinadi */
  lead?: { id: string; full_name: string; phone: string | null; interest: string | null } | null;
  products: CatalogProduct[];
  /** null — zavod tanlash ruxsati yo'q */
  factories: { id: string; name: string }[] | null;
  canCost: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const [customer, setCustomer] = useState(initial.customer);
  const [factoryId, setFactoryId] = useState(initial.factory_id ?? "");
  const [deadline, setDeadline] = useState(initial.deadline ?? "");
  const [address, setAddress] = useState(initial.delivery_address ?? "");
  const [notes, setNotes] = useState(initial.notes ?? (lead?.interest ? `Lid so'rovi: ${lead.interest}` : ""));
  const [discount, setDiscount] = useState<number | null>(initial.discount ?? null);
  const [rows, setRows] = useState<Row[]>(
    initial.items.length ? initial.items.map((i) => ({ ...i, key: i.id ?? Math.random().toString(36).slice(2) })) : [newRow()],
  );

  const totals = useMemo(() => {
    const sale = rows.reduce((a, r) => a + r.qty * (r.sale_price || 0), 0);
    const cost = rows.reduce((a, r) => a + r.qty * (r.cost_price || 0), 0);
    const missingCost = rows.some((r) => r.title && !r.cost_price);
    return { sale, cost, missingCost, net: sale - (discount ?? 0) };
  }, [rows, discount]);

  const update = (key: string, patch: Partial<Row>) =>
    setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  function pickProduct(key: string, title: string) {
    const p = products.find((x) => x.name.toLowerCase() === title.trim().toLowerCase());
    if (!p) {
      update(key, { title, product_id: null });
      return;
    }
    const row = rows.find((r) => r.key === key);
    update(key, {
      title: p.name,
      product_id: p.id,
      sale_price: row?.sale_price || p.base_price,
      cost_price: canCost ? (row?.cost_price ?? p.cost_price) : row?.cost_price,
    });
    if (factories && !factoryId && p.factory_id) setFactoryId(p.factory_id);
  }

  async function upload(key: string, file: File) {
    update(key, { uploading: true });
    const supabase = createClient();
    const ext = file.name.split(".").pop()?.toLowerCase() ?? "jpg";
    const path = `${companyId}/orders/${crypto.randomUUID()}.${ext}`;
    const { error } = await supabase.storage.from("order-files").upload(path, file, { upsert: false });
    if (error) {
      setError(`Fayl yuklanmadi: ${error.message}`);
      update(key, { uploading: false });
    } else {
      update(key, { uploading: false, sketch_url: path });
    }
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (canCost && rows.some((r) => r.cost_price != null && r.cost_price > 0 && r.cost_price < MIN_COST)) {
      setError(`Tannarx ${formatNumber(MIN_COST)} so'mdan kam bo'lishi mumkin emas. Zavod narxini kiriting yoki maydonni bo'sh qoldiring.`);
      return;
    }
    const input: OrderInput = {
      id: initial.id ?? null,
      lead_id: lead?.id ?? initial.lead_id ?? null,
      customer,
      factory_id: factories ? factoryId || null : undefined,
      deadline: deadline || null,
      delivery_address: address || null,
      notes: notes || null,
      expected_advance: initial.expected_advance ?? null,
      discount: discount ?? 0,
      items: rows
        .filter((r) => r.title.trim())
        .map(({ key: _k, uploading: _u, ...r }) => ({ ...r, cost_price: canCost ? r.cost_price : undefined })),
    };
    start(async () => {
      const res = await saveOrder(input);
      if (res.error) setError(res.error);
      else router.push(`/buyurtmalar/${res.id}`);
    });
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <datalist id="catalog">
        {products.map((p) => (
          <option key={p.id} value={p.name}>{p.category}</option>
        ))}
      </datalist>

      {/* Mijoz */}
      <section className="card space-y-3">
        <h2 className="font-semibold">Mijoz</h2>
        {lead ? (
          <p className="text-sm">
            <b>{lead.full_name}</b> {lead.phone && <>· {formatPhone(lead.phone)}</>}
            <span className="text-slate-500"> — liddan. Saqlanganda lid &quot;Yutildi&quot;ga o&apos;tadi.</span>
          </p>
        ) : customer.id ? (
          <p className="text-sm">
            <b>{customer.full_name}</b> {customer.phone && <>· {formatPhone(customer.phone)}</>}
          </p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="c_name">Ism</label>
              <input
                id="c_name"
                className="input"
                required
                value={customer.full_name ?? ""}
                onChange={(e) => setCustomer({ ...customer, full_name: e.target.value })}
              />
            </div>
            <div>
              <label className="label" htmlFor="c_phone">Telefon</label>
              <input
                id="c_phone"
                className="input"
                type="tel"
                required
                placeholder="90 123 45 67"
                value={customer.phone ?? ""}
                onChange={(e) => setCustomer({ ...customer, phone: e.target.value })}
              />
              <p className="mt-1 text-xs text-slate-500">Bu raqamli mijoz bazada bo&apos;lsa, o&apos;shanga bog&apos;lanadi.</p>
            </div>
          </div>
        )}
      </section>

      {/* Mahsulotlar */}
      <section className="card space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold">Mahsulotlar</h2>
          <button type="button" className="btn-ghost py-1" onClick={() => setRows((r) => [...r, newRow()])}>
            + Qator
          </button>
        </div>

        {rows.map((r, idx) => (
          <div key={r.key} className="space-y-3 rounded-lg border border-slate-200 p-3">
            <div className="flex items-start gap-2">
              <span className="mt-2 text-sm text-slate-400">{idx + 1}.</span>
              <div className="flex-1">
                <input
                  list="catalog"
                  className="input"
                  placeholder="Mahsulot nomi (katalogdan tanlang yoki yozing)"
                  value={r.title}
                  onChange={(e) => pickProduct(r.key, e.target.value)}
                  aria-label="Mahsulot nomi"
                />
              </div>
              {rows.length > 1 && (
                <button
                  type="button"
                  className="mt-2 text-sm text-rose-600 hover:underline"
                  onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))}
                >
                  O&apos;chirish
                </button>
              )}
            </div>

            <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
              {(
                [
                  ["width_mm", "Eni, mm"],
                  ["height_mm", "Bo'yi, mm"],
                  ["depth_mm", "Chuqurligi, mm"],
                ] as const
              ).map(([k, label]) => (
                <div key={k}>
                  <label className="text-xs text-slate-500">{label}</label>
                  <input
                    inputMode="numeric"
                    className="input"
                    value={r[k] ?? ""}
                    onChange={(e) => update(r.key, { [k]: Number(e.target.value.replace(/\D/g, "")) || null })}
                  />
                </div>
              ))}
              <div>
                <label className="text-xs text-slate-500">Material</label>
                <input className="input" placeholder="LDSP, MDF..." value={r.material ?? ""} onChange={(e) => update(r.key, { material: e.target.value })} />
              </div>
              <div>
                <label className="text-xs text-slate-500">Rang</label>
                <input className="input" value={r.color ?? ""} onChange={(e) => update(r.key, { color: e.target.value })} />
              </div>
              <div>
                <label className="text-xs text-slate-500">Soni</label>
                <input
                  inputMode="numeric"
                  className="input"
                  value={r.qty}
                  onChange={(e) => update(r.key, { qty: Math.max(1, Number(e.target.value.replace(/\D/g, "")) || 1) })}
                />
              </div>
            </div>

            <div className="grid gap-2 sm:grid-cols-3">
              <div>
                <label className="text-xs text-slate-500">Sotuv narxi (dona)</label>
                <MoneyInput key={`s-${r.product_id ?? ""}`} value={r.sale_price} onChange={(n) => update(r.key, { sale_price: n ?? 0 })} />
              </div>
              {canCost && (
                <div>
                  <label className="text-xs text-slate-500">Zavod narxi (dona)</label>
                  <MoneyInput key={`c-${r.product_id ?? ""}`} value={r.cost_price} onChange={(n) => update(r.key, { cost_price: n })} />
                </div>
              )}
              <div>
                <label className="text-xs text-slate-500">Eskiz yoki rasm</label>
                <div className="flex items-center gap-2">
                  <input
                    type="file"
                    accept="image/*,application/pdf"
                    className="w-full text-xs"
                    onChange={(e) => e.target.files?.[0] && upload(r.key, e.target.files[0])}
                  />
                  {r.uploading && <span className="text-xs text-slate-500">...</span>}
                  {!r.uploading && r.sketch_url && <span className="text-xs text-emerald-700">✓</span>}
                </div>
              </div>
            </div>

            <input
              className="input"
              placeholder="Izoh: fasad turi, tutqich, furnitura..."
              value={r.notes ?? ""}
              onChange={(e) => update(r.key, { notes: e.target.value })}
            />
          </div>
        ))}

        <div className="flex flex-wrap justify-end gap-x-6 gap-y-1 border-t border-slate-100 pt-3 text-sm">
          <span>Jami: <b>{formatSum(totals.sale)}</b></span>
          {canCost && (
            <>
              <span className="text-slate-600">Tannarx: {formatSum(totals.cost)}</span>
              <span className={totals.net - totals.cost >= 0 ? "text-emerald-700" : "text-rose-700"}>
                Foyda: <b>{formatSum(totals.net - totals.cost)}</b>
              </span>
            </>
          )}
        </div>
        {canCost && totals.missingCost && (
          <p className="text-right text-xs text-amber-700">Ba&apos;zi qatorlarda zavod narxi yo&apos;q — foyda to&apos;liq emas.</p>
        )}
      </section>

      {/* Shartlar */}
      <section className="card grid gap-3 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="deadline">Mijozga va&apos;da qilingan sana</label>
          <input id="deadline" type="date" className="input" value={deadline} onChange={(e) => setDeadline(e.target.value)} />
        </div>
        {factories && (
          <div>
            <label className="label" htmlFor="factory">Zavod</label>
            <select id="factory" className="input" value={factoryId} onChange={(e) => setFactoryId(e.target.value)}>
              <option value="">Hali tanlanmagan</option>
              {factories.map((f) => (
                <option key={f.id} value={f.id}>{f.name}</option>
              ))}
            </select>
          </div>
        )}
        <div className="sm:col-span-2">
          <label className="label" htmlFor="address">Yetkazish manzili</label>
          <input id="address" className="input" value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Tuman, ko'cha, uy, mo'ljal" />
        </div>
        <div>
          <label className="label" htmlFor="discount">Chegirma</label>
          <MoneyInput id="discount" value={discount} onChange={setDiscount} placeholder="0" />
        </div>
        <div className="sm:col-span-2">
          <label className="label" htmlFor="notes">Izoh</label>
          <textarea id="notes" rows={2} className="input" value={notes} onChange={(e) => setNotes(e.target.value)} />
        </div>
      </section>

      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      <div className="flex gap-2">
        <button className="btn" disabled={pending || rows.some((r) => r.uploading)}>
          {pending ? "Saqlanmoqda..." : initial.id ? "Saqlash" : "Buyurtma yaratish"}
        </button>
        <Link href={initial.id ? `/buyurtmalar/${initial.id}` : "/buyurtmalar"} className="btn-ghost">Bekor</Link>
      </div>
    </form>
  );
}
