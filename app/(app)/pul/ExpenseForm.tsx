"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { MoneyInput } from "@/components/MoneyInput";
import { METHOD_LABEL, type PaymentMethod } from "@/lib/money";
import { addPayment } from "./actions";

/** Buyurtmaga bog'lanmagan xarajat: ijara, reklama, maosh va h.k. */
export function ExpenseForm() {
  const router = useRouter();
  const [amount, setAmount] = useState<number | null>(null);
  const [method, setMethod] = useState<PaymentMethod>("cash");
  const [note, setNote] = useState("");
  const [paidOn, setPaidOn] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [key, setKey] = useState(0);
  const [pending, start] = useTransition();

  return (
    <form
      key={key}
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (note.trim().length < 2) {
          setError("Nima uchun ekanini yozing");
          return;
        }
        setError(null);
        start(async () => {
          const res = await addPayment({ orderId: null, direction: "out", kind: "other", amount: amount ?? 0, method, note, paidOn: paidOn || null });
          if (res.error) setError(res.error);
          else {
            setAmount(null);
            setNote("");
            setKey((k) => k + 1);
            router.refresh();
          }
        });
      }}
    >
      <input className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Nima uchun: ijara, Instagram reklama..." />
      <div className="grid grid-cols-2 gap-2">
        <MoneyInput value={amount} onChange={setAmount} placeholder="Summa" />
        <select className="input" value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod)} aria-label="Usul">
          {(Object.keys(METHOD_LABEL) as PaymentMethod[]).map((m) => (
            <option key={m} value={m}>{METHOD_LABEL[m]}</option>
          ))}
        </select>
      </div>
      <input type="date" className="input" value={paidOn} onChange={(e) => setPaidOn(e.target.value)} aria-label="Sana" title="Bo'sh qolsa — bugun" />
      {error && <p className="text-sm text-red-600">{error}</p>}
      <button className="btn w-full" disabled={pending}>{pending ? "Saqlanmoqda..." : "Xarajatni kiritish"}</button>
    </form>
  );
}
