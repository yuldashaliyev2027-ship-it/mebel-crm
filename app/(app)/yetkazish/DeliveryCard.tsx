"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { MoneyInput } from "@/components/MoneyInput";
import { formatPhone, formatSum } from "@/lib/leads";
import { DELIVERY_STATUS, formatDateTime, METHOD_LABEL, type DeliveryStatus, type PaymentMethod } from "@/lib/money";
import { MAX_PHOTO_BYTES } from "@/lib/production";
import { updateDelivery } from "./actions";

export type DeliveryRow = {
  id: string;
  order_id: string;
  number: string;
  scheduled_at: string;
  status: DeliveryStatus;
  driver_name: string | null;
  customer_name: string;
  customer_phone: string;
  address: string | null;
  items_summary: string | null;
  to_collect: number;
  collected_amount: number;
  note: string | null;
  failed_reason: string | null;
  cost: number | null;
};

export function DeliveryCard({
  d,
  companyId,
  canAct,
  showOrderLink,
  extra,
}: {
  d: DeliveryRow;
  companyId: string;
  canAct: boolean;
  showOrderLink: boolean;
  /** Dispetcher uchun: transport, o'rnatish */
  extra?: { vehicle: string | null; installer: string | null; install: boolean };
}) {
  const router = useRouter();
  const [mode, setMode] = useState<"none" | "deliver" | "fail">("none");
  const [file, setFile] = useState<File | null>(null);
  const [collected, setCollected] = useState<number | null>(d.to_collect || null);
  const [method, setMethod] = useState<PaymentMethod>("cash");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const st = DELIVERY_STATUS[d.status];
  const open = d.status === "planned" || d.status === "on_the_way";

  const run = (status: DeliveryStatus, extra: { note?: string; photoPath?: string | null; collected?: number | null; method?: PaymentMethod } = {}) =>
    start(async () => {
      setError(null);
      const res = await updateDelivery({ deliveryId: d.id, orderId: d.order_id, status, ...extra });
      if (res.error) setError(res.error);
      else {
        setMode("none");
        router.refresh();
      }
    });

  async function deliver() {
    if (!file) {
      setError("Topshirish rasmini oling: mebel o'rnatilgan joyda");
      return;
    }
    if (file.size > MAX_PHOTO_BYTES) {
      setError("Rasm 10 MB dan katta");
      return;
    }
    const ext = file.name.split(".").pop()?.toLowerCase() ?? "jpg";
    const path = `${companyId}/delivery/${crypto.randomUUID()}.${ext}`;
    const { error: upErr } = await createClient().storage.from("order-files").upload(path, file);
    if (upErr) {
      setError(`Rasm yuklanmadi: ${upErr.message}`);
      return;
    }
    run("delivered", { note, photoPath: path, collected, method });
  }

  return (
    <article className="card space-y-2 text-sm">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-xs text-slate-500">{formatDateTime(d.scheduled_at)}</p>
          <p className="text-base font-semibold">
            {showOrderLink ? (
              <Link href={`/buyurtmalar/${d.order_id}`} className="hover:text-brand-600">{d.number}</Link>
            ) : (
              d.number
            )}{" "}
            · {d.customer_name}
          </p>
        </div>
        <span className={`rounded px-2 py-0.5 text-xs ${st.badge}`}>{st.label}</span>
      </div>

      {d.items_summary && <p className="text-slate-700">{d.items_summary}</p>}
      <p>
        📍 {d.address ?? "Manzil yo'q"}
        {d.address && (
          <>
            {" "}
            <a
              className="text-brand-600 underline"
              target="_blank"
              rel="noopener noreferrer"
              href={`https://yandex.uz/maps/?text=${encodeURIComponent(d.address)}`}
            >
              xarita
            </a>
          </>
        )}
      </p>
      <p>
        ☎ <a href={`tel:${d.customer_phone}`} className="text-brand-600">{formatPhone(d.customer_phone)}</a>
        {d.driver_name && <span className="text-slate-500"> · Haydovchi: {d.driver_name}</span>}
      </p>
      {extra && (extra.vehicle || extra.install) && (
        <p className="text-slate-600">
          {extra.vehicle && <>🚚 {extra.vehicle}</>}
          {extra.vehicle && extra.install && " · "}
          {extra.install && <>🔧 O&apos;rnatish{extra.installer ? `: ${extra.installer}` : " (o'rnatuvchi tanlanmagan)"}</>}
        </p>
      )}
      {open && d.to_collect > 0 && (
        <p className="rounded bg-amber-50 px-2 py-1 font-medium text-amber-900">Mijozdan olinadi: {formatSum(d.to_collect)}</p>
      )}
      {d.status === "delivered" && d.collected_amount > 0 && (
        <p className="text-emerald-700">Olindi: {formatSum(d.collected_amount)}</p>
      )}
      {d.note && <p className="text-slate-600">Izoh: {d.note}</p>}
      {d.failed_reason && <p className="text-rose-700">Sabab: {d.failed_reason}</p>}
      {d.cost != null && d.cost > 0 && <p className="text-xs text-slate-500">Xarajat: {formatSum(d.cost)}</p>}

      {canAct && open && mode === "none" && (
        <div className="flex flex-wrap gap-2 pt-1">
          {d.status === "planned" && (
            <button type="button" className="btn" disabled={pending} onClick={() => run("on_the_way")}>
              Yo&apos;lga chiqdim
            </button>
          )}
          <button type="button" className="btn bg-emerald-600 hover:bg-emerald-700" onClick={() => setMode("deliver")}>
            Topshirdim
          </button>
          <button type="button" className="btn-ghost text-rose-700" onClick={() => setMode("fail")}>
            Topshirilmadi
          </button>
        </div>
      )}

      {mode === "deliver" && (
        <div className="space-y-2 rounded-lg bg-emerald-50 p-3">
          <label className="block">
            <span className="text-xs text-slate-600">Topshirish rasmi (majburiy)</span>
            <input type="file" accept="image/*" capture="environment" className="mt-1 block w-full text-sm" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          </label>
          {d.to_collect > 0 && (
            <div className="grid grid-cols-2 gap-2">
              <div>
                <span className="text-xs text-slate-600">Olingan summa</span>
                <MoneyInput value={collected} onChange={setCollected} />
              </div>
              <div>
                <span className="text-xs text-slate-600">Qanday</span>
                <select className="input" value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod)}>
                  {(Object.keys(METHOD_LABEL) as PaymentMethod[]).map((m) => (
                    <option key={m} value={m}>{METHOD_LABEL[m]}</option>
                  ))}
                </select>
              </div>
            </div>
          )}
          <input className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Izoh (ixtiyoriy)" />
          <div className="flex gap-2">
            <button type="button" className="btn bg-emerald-600 hover:bg-emerald-700" disabled={pending} onClick={deliver}>
              {pending ? "Saqlanmoqda..." : "Tasdiqlash"}
            </button>
            <button type="button" className="btn-ghost" onClick={() => setMode("none")}>Bekor</button>
          </div>
        </div>
      )}

      {mode === "fail" && (
        <div className="space-y-2 rounded-lg bg-rose-50 p-3">
          <input className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Nega? Masalan: mijoz uyda yo'q, eshikdan sig'madi" />
          <div className="flex gap-2">
            <button type="button" className="btn bg-rose-600 hover:bg-rose-700" disabled={pending} onClick={() => run("failed", { note })}>
              Saqlash
            </button>
            <button type="button" className="btn-ghost" onClick={() => setMode("none")}>Bekor</button>
          </div>
        </div>
      )}

      {error && <p className="text-sm text-red-600">{error}</p>}
    </article>
  );
}
