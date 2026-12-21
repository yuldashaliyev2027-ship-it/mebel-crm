"use client";

import { useActionState, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ACCOUNT_KIND_LABEL, type AccountKind } from "@/lib/money";
import { formatNumber } from "@/lib/format";
import { addCategory, addTransfer, saveAccount, saveBudget, voidTransfer, type FinState } from "./actions";

function Result({ state }: { state: FinState }) {
  return (
    <>
      {state.ok && <p className="text-sm text-emerald-700">{state.ok}</p>}
      {state.error && <p className="text-sm text-red-600">{state.error}</p>}
    </>
  );
}

type Account = { id: string; name: string; kind: string; opening_balance: number; is_active: boolean };

export function AccountRowForm({ account }: { account: Account }) {
  const [state, action, pending] = useActionState<FinState, FormData>(saveAccount.bind(null, account.id), {});
  return (
    <form action={action} className="flex flex-wrap items-end gap-2">
      <input name="name" defaultValue={account.name} className="input max-w-[12rem]" aria-label="Hisob nomi" />
      <label className="text-xs text-slate-500">
        Boshlang&apos;ich qoldiq
        <input name="opening_balance" inputMode="numeric" defaultValue={account.opening_balance ? formatNumber(account.opening_balance) : ""} className="input max-w-[10rem]" />
      </label>
      <label className="flex items-center gap-1 text-sm">
        <input type="hidden" name="is_active" value="off" />
        <input type="checkbox" name="is_active" value="on" defaultChecked={account.is_active} />
        faol
      </label>
      <button className="btn-ghost" disabled={pending}>{pending ? "..." : "Saqlash"}</button>
      <Result state={state} />
    </form>
  );
}

export function NewAccountForm() {
  const [state, action, pending] = useActionState<FinState, FormData>(saveAccount.bind(null, null), {});
  return (
    <form action={action} className="flex flex-wrap items-end gap-2">
      <input name="name" required className="input max-w-[12rem]" placeholder="Masalan: Kapitalbank" aria-label="Yangi hisob nomi" />
      <select name="kind" className="input max-w-[10rem]" aria-label="Turi" defaultValue="bank">
        {(Object.keys(ACCOUNT_KIND_LABEL) as AccountKind[]).map((k) => (
          <option key={k} value={k}>{ACCOUNT_KIND_LABEL[k]}</option>
        ))}
      </select>
      <input name="opening_balance" inputMode="numeric" className="input max-w-[10rem]" placeholder="Boshlang'ich qoldiq" aria-label="Boshlang'ich qoldiq" />
      <button className="btn" disabled={pending}>{pending ? "..." : "Hisob qo'shish"}</button>
      <Result state={state} />
    </form>
  );
}

export function TransferForm({ accounts }: { accounts: { id: string; name: string }[] }) {
  const [state, action, pending] = useActionState<FinState, FormData>(addTransfer, {});
  return (
    <form action={action} className="space-y-2">
      <div className="grid grid-cols-2 gap-2">
        <select name="from" className="input" aria-label="Qayerdan" defaultValue={accounts[0]?.id}>
          {accounts.map((a) => (
            <option key={a.id} value={a.id}>{a.name}</option>
          ))}
        </select>
        <select name="to" className="input" aria-label="Qayerga" defaultValue={accounts[1]?.id}>
          {accounts.map((a) => (
            <option key={a.id} value={a.id}>{a.name}</option>
          ))}
        </select>
      </div>
      <input name="amount" inputMode="numeric" required className="input" placeholder="Summa" aria-label="Summa" />
      <input name="note" className="input" placeholder="Izoh: inkassatsiya, kartadan yechildi..." aria-label="Izoh" />
      <input name="day" type="date" className="input" aria-label="Sana" title="Bo'sh qolsa — bugun" />
      <Result state={state} />
      <button className="btn w-full" disabled={pending}>{pending ? "..." : "O'tkazish"}</button>
    </form>
  );
}

export function VoidTransferButton({ id }: { id: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="text-xs text-rose-600 hover:underline">
        bekor qilish
      </button>
    );
  }
  return (
    <span className="flex items-center gap-1">
      <input value={reason} onChange={(e) => setReason(e.target.value)} className="input h-7 max-w-[10rem] text-xs" placeholder="Sababi" aria-label="Sababi" />
      <button
        type="button"
        disabled={pending}
        className="text-xs text-rose-600"
        onClick={() =>
          start(async () => {
            const r = await voidTransfer(id, reason);
            if (r.error) setError(r.error);
            else {
              setOpen(false);
              router.refresh();
            }
          })
        }
      >
        {pending ? "..." : "tasdiqlash"}
      </button>
      {error && <span className="text-xs text-red-600">{error}</span>}
    </span>
  );
}

export function BudgetForm({
  month,
  rows,
}: {
  month: string;
  rows: { category_id: string; category: string; budget: number | null; actual: number; remaining: number | null }[];
}) {
  const [state, action, pending] = useActionState<FinState, FormData>(saveBudget.bind(null, month), {});
  return (
    <form action={action} className="card overflow-x-auto p-0">
      <table className="w-full text-sm">
        <thead className="border-b border-slate-200 text-left text-xs uppercase text-slate-500">
          <tr>
            <th className="px-4 py-2">Kategoriya</th>
            <th className="px-4 py-2">Budjet</th>
            <th className="px-4 py-2 text-right">Sarflandi</th>
            <th className="px-4 py-2 text-right">Qoldi</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((r) => {
            const over = r.remaining !== null && r.remaining < 0;
            const pct = r.budget ? Math.min(100, Math.round((r.actual / r.budget) * 100)) : null;
            return (
              <tr key={r.category_id}>
                <td className="px-4 py-2">{r.category}</td>
                <td className="px-4 py-2">
                  <input
                    name={`b_${r.category_id}`}
                    inputMode="numeric"
                    defaultValue={r.budget ? formatNumber(r.budget) : ""}
                    className="input h-8 max-w-[9rem]"
                    aria-label={`${r.category} budjeti`}
                  />
                </td>
                <td className="px-4 py-2 text-right">
                  {formatNumber(r.actual) || "0"}
                  {pct !== null && (
                    <div className="ml-auto mt-1 h-1 w-24 rounded bg-slate-100">
                      <div className={`h-1 rounded ${over ? "bg-rose-500" : "bg-emerald-500"}`} style={{ width: `${pct}%` }} />
                    </div>
                  )}
                </td>
                <td className={`px-4 py-2 text-right ${over ? "font-semibold text-rose-700" : "text-slate-600"}`}>
                  {r.remaining === null ? "—" : (over ? "−" : "") + formatNumber(Math.abs(r.remaining))}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <div className="flex items-center gap-3 border-t border-slate-100 px-4 py-2">
        <button className="btn" disabled={pending}>{pending ? "Saqlanmoqda..." : "Budjetni saqlash"}</button>
        <Result state={state} />
      </div>
    </form>
  );
}

export function CategoryForm() {
  const [state, action, pending] = useActionState<FinState, FormData>(addCategory, {});
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <input name="name" required className="input max-w-[14rem]" placeholder="Yangi kategoriya" aria-label="Yangi kategoriya" />
      <button className="btn-ghost" disabled={pending}>{pending ? "..." : "Qo'shish"}</button>
      <Result state={state} />
    </form>
  );
}
