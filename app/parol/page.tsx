"use client";

import { useActionState } from "react";
import { changePassword, type PasswordState } from "./actions";

export default function ChangePasswordPage() {
  const [state, action, pending] = useActionState<PasswordState, FormData>(changePassword, {});
  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <form action={action} className="card w-full max-w-sm space-y-4">
        <div>
          <h1 className="text-lg font-semibold">Yangi parol o&apos;rnating</h1>
          <p className="text-sm text-slate-600">Vaqtinchalik parolni faqat siz biladigan parolga almashtiring.</p>
        </div>
        <div>
          <label className="label" htmlFor="password">Yangi parol</label>
          <input id="password" name="password" type="password" minLength={8} required autoComplete="new-password" className="input" />
        </div>
        <div>
          <label className="label" htmlFor="confirm">Takrorlang</label>
          <input id="confirm" name="confirm" type="password" minLength={8} required autoComplete="new-password" className="input" />
        </div>
        {state.error && <p className="text-sm text-red-600">{state.error}</p>}
        <button className="btn w-full" disabled={pending}>{pending ? "Saqlanmoqda..." : "Saqlash"}</button>
      </form>
    </main>
  );
}
