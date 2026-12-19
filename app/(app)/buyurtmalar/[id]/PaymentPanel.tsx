"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { MoneyInput } from "@/components/MoneyInput";
import { formatSum } from "@/lib/leads";
import {
  formatDateTime,
  KIND_LABEL,
  METHOD_LABEL,
  ORDER_PAYMENT_OPTIONS,
  type PaymentKind,
  type PaymentMethod,
} from "@/lib/money";
import { addPayment, voidPayment } from "../../pul/actions";

export type PaymentRow = {
  id: string;
  direction: "in" | "out";
  kind: PaymentKind;
  amount: number;
  method: PaymentMethod;
  paid_at: string;
  note: string | null;
  voided_at: string | null;
  void_reason: string | null;
  author: string | null;
};

export function PaymentPanel({
  orderId,
  payments,
  debt,
  factoryDebt,
  canEdit,
  canCost,
  acceptsPayments,
  pendingAdvance = 0,
}: {
  orderId: string;
  payments: PaymentRow[];
  debt: number;
  factoryDebt: number | null;
  canEdit: boolean;
  canCost: boolean;
  /** Qoralama/bekor/yopilgan buyurtmaga mijoz to'lovi olinmaydi */
  acceptsPayments: boolean;
  /** Tashqi manba aytgan, kassada tasdiqlanmagan avans (avtomatik kirim qilinmaydi) */
  pendingAdvance?: number;
}) {
  const router = useRouter();
  const options = ORDER_PAYMENT_OPTIONS.filter(
    (o) => (!o.needsCost || canCost) && (o.direction === "out" || o.kind === "refund" || acceptsPayments),
  );
  const paidSomething = payments.some((p) => p.direction === "in" && !p.voided_at && p.kind !== "refund");
  const [opt, setOpt] = useState(options.find((o) => o.kind === (paidSomething ? "balance" : "advance"))?.key ?? options[0]?.key);
  const [amount, setAmount] = useState<number | null>(null);
  const [method, setMethod] = useState<PaymentMethod>("cash");
  const [note, setNote] = useState("");
  const [paidOn, setPaidOn] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [formKey, setFormKey] = useState(0);
  const current = options.find((o) => o.key === opt);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!current) return;
    setError(null);
    start(async () => {
      const res = await addPayment({
        orderId,
        direction: current.direction,
        kind: current.kind,
        amount: amount ?? 0,
        method,
        note,
        paidOn: paidOn || null,
      });
      if (res.error) setError(res.error);
      else {
        setAmount(null);
        setNote("");
        setFormKey((k) => k + 1);
        router.refresh();
      }
    });
  }

  function cancel(p: PaymentRow) {
    const reason = prompt(`${formatSum(p.amount)} to'lovni bekor qilish sababi:`);
    if (!reason) return;
    start(async () => {
      const res = await voidPayment(p.id, reason, orderId);
      if (res.error) setError(res.error);
      else router.refresh();
    });
  }

  const fill = () => {
    if (current?.direction === "in" && current.kind !== "refund") return debt > 0 ? debt : null;
    if (current?.kind === "factory") return factoryDebt && factoryDebt > 0 ? factoryDebt : null;
    return null;
  };

  return (
    <section className="card space-y-3">
      <h2 className="font-semibold">To&apos;lovlar</h2>

      {payments.length > 0 ? (
        <ul className="divide-y divide-slate-100 text-sm">
          {payments.map((p) => (
            <li key={p.id} className={`flex items-start justify-between gap-3 py-2 ${p.voided_at ? "text-slate-400" : ""}`}>
              <div>
                <span className={p.voided_at ? "line-through" : ""}>
                  {KIND_LABEL[p.kind]} · {METHOD_LABEL[p.method]}
                </span>
                <div className="text-xs text-slate-500">
                  {formatDateTime(p.paid_at)}
                  {p.author && <> · {p.author}</>}
                  {p.note && <> · {p.note}</>}
                </div>
                {p.voided_at && <div className="text-xs text-rose-600">Bekor qilingan: {p.void_reason}</div>}
              </div>
              <div className="flex items-center gap-3">
                <span
                  className={`font-medium ${p.voided_at ? "line-through" : p.direction === "out" || p.kind === "refund" ? "text-rose-700" : "text-emerald-700"}`}
                >
                  {p.direction === "out" || p.kind === "refund" ? "−" : "+"}
                  {formatSum(p.amount)}
                </span>
                {canEdit && !p.voided_at && (
                  <button type="button" className="text-xs text-slate-500 hover:text-rose-600" onClick={() => cancel(p)}>
                    bekor
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-slate-500">Hali to&apos;lov yo&apos;q.</p>
      )}

      {canEdit && pendingAdvance > 0 && options.some((o) => o.key === "in-advance") && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          <span>Kutilayotgan avans: <b>{formatSum(pendingAdvance)}</b> — pul tushganini tekshirgandan keyin tasdiqlang.</span>
          <button
            type="button"
            className="btn-ghost px-2 py-1 text-xs"
            onClick={() => {
              setOpt("in-advance");
              setAmount(pendingAdvance);
              setNote("Tashqi buyurtma avansi — to'lov dalili tekshirildi");
              setFormKey((k) => k + 1);
            }}
          >
            Avansni tasdiqlash
          </button>
        </div>
      )}

      {canEdit && options.length > 0 && (
        <form key={formKey} onSubmit={submit} className="grid gap-2 rounded-lg bg-slate-50 p-3 sm:grid-cols-2">
          <select className="input" value={opt} onChange={(e) => setOpt(e.target.value)} aria-label="To'lov turi">
            {options.map((o) => (
              <option key={o.key} value={o.key}>{o.label}</option>
            ))}
          </select>
          <div className="flex gap-2">
            <MoneyInput key={`${opt}-${formKey}`} value={amount} onChange={setAmount} placeholder="Summa" />
            {fill() && (
              <button
                type="button"
                className="btn-ghost shrink-0 px-2 py-1 text-xs"
                title="Qolgan summani qo'yish"
                onClick={() => {
                  setAmount(fill());
                  setFormKey((k) => k + 1);
                }}
              >
                Hammasi
              </button>
            )}
          </div>
          <select className="input" value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod)} aria-label="Usul">
            {(Object.keys(METHOD_LABEL) as PaymentMethod[]).map((m) => (
              <option key={m} value={m}>{METHOD_LABEL[m]}</option>
            ))}
          </select>
          <input type="date" className="input" value={paidOn} onChange={(e) => setPaidOn(e.target.value)} aria-label="Sana (bo'sh = bugun)" title="Bo'sh qolsa — hozir" />
          <input className="input sm:col-span-2" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Izoh (chek raqami va h.k.)" />
          {error && <p className="text-sm text-red-600 sm:col-span-2">{error}</p>}
          <button className="btn sm:col-span-2" disabled={pending}>{pending ? "Saqlanmoqda..." : "To'lovni kiritish"}</button>
        </form>
      )}
    </section>
  );
}
