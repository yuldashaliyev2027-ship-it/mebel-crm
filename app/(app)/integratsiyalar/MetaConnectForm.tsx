"use client";

import { useActionState } from "react";
import { connectMetaPage, type MetaFormState } from "./actions";

export function MetaConnectForm({
  members,
  disabled,
}: {
  members: { id: string; full_name: string }[];
  disabled: boolean;
}) {
  const [state, action, pending] = useActionState<MetaFormState, FormData>(connectMetaPage, {});
  return (
    <form action={action} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="page_id">Facebook sahifa ID</label>
          <input id="page_id" name="page_id" required inputMode="numeric" className="input" placeholder="1234567890" />
        </div>
        <div>
          <label className="label" htmlFor="default_assignee">Lidlar kimga tushsin</label>
          <select id="default_assignee" name="default_assignee" className="input" defaultValue="">
            <option value="">Hech kimga (hamma ko&apos;radi)</option>
            {members.map((m) => (
              <option key={m.id} value={m.id}>{m.full_name}</option>
            ))}
          </select>
        </div>
      </div>
      <div>
        <label className="label" htmlFor="token">Access token</label>
        <textarea id="token" name="token" required rows={3} className="input font-mono text-xs" autoComplete="off" spellCheck={false} />
        <p className="mt-1 text-xs text-slate-500">
          Token faqat serverda saqlanadi, bu sahifada qayta ko&apos;rinmaydi.
        </p>
      </div>
      {state.error && <p className="rounded-lg bg-rose-50 p-3 text-sm text-rose-800">{state.error}</p>}
      {state.ok && <p className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{state.ok}</p>}
      <button className="btn" disabled={pending || disabled}>{pending ? "Tekshirilmoqda..." : "Sahifani ulash"}</button>
    </form>
  );
}
