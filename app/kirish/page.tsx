"use client";

import { useActionState, useState } from "react";
import { authAction, type AuthState } from "./actions";

export default function LoginPage() {
  const [mode, setMode] = useState<"in" | "up">("in");
  const [state, action, pending] = useActionState<AuthState, FormData>(authAction, {});

  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex items-center gap-2">
          <div className="grid h-10 w-10 place-items-center rounded-xl bg-brand-600 font-bold text-white">
            M
          </div>
          <span className="text-xl font-bold">Mebel CRM</span>
        </div>

        <form action={action} className="card space-y-4">
          <input type="hidden" name="mode" value={mode} />
          <h1 className="text-lg font-semibold">
            {mode === "in" ? "Tizimga kirish" : "Ro'yxatdan o'tish"}
          </h1>

          <div>
            <label className="label" htmlFor="email">Email</label>
            <input id="email" name="email" type="email" autoComplete="email" required className="input" />
          </div>
          <div>
            <label className="label" htmlFor="password">Parol</label>
            <input
              id="password"
              name="password"
              type="password"
              autoComplete={mode === "in" ? "current-password" : "new-password"}
              minLength={mode === "up" ? 8 : undefined}
              required
              className="input"
            />
          </div>

          {state.error && <p className="text-sm text-red-600">{state.error}</p>}
          {state.info && <p className="text-sm text-emerald-700">{state.info}</p>}

          <button className="btn w-full" disabled={pending}>
            {pending ? "Kuting..." : mode === "in" ? "Kirish" : "Ro'yxatdan o'tish"}
          </button>

          <p className="text-center text-sm text-slate-600">
            {mode === "in" ? "Kompaniyangiz hali yo'qmi? " : "Akkauntingiz bormi? "}
            <button
              type="button"
              className="font-medium text-brand-600 hover:underline"
              onClick={() => setMode(mode === "in" ? "up" : "in")}
            >
              {mode === "in" ? "Ro'yxatdan o'ting" : "Kiring"}
            </button>
          </p>
        </form>

        <p className="mt-4 text-center text-xs text-slate-500">
          Xodimlar akkauntni o&apos;zi ochmaydi: uni kompaniya egasi &quot;Jamoa&quot; bo&apos;limida yaratadi.
        </p>
      </div>
    </main>
  );
}
