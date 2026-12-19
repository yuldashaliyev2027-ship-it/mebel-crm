"use client";

import { useActionState } from "react";
import { createCompany, type OnboardState } from "./actions";

export default function OnboardingPage() {
  const [state, action, pending] = useActionState<OnboardState, FormData>(createCompany, {});

  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <form action={action} className="card w-full max-w-md space-y-4">
        <div>
          <h1 className="text-lg font-semibold">Kompaniyangizni oching</h1>
          <p className="text-sm text-slate-600">14 kun bepul. Karta so&apos;ralmaydi.</p>
        </div>

        <div>
          <label className="label" htmlFor="name">Kompaniya nomi</label>
          <input id="name" name="name" required className="input" placeholder="Masalan: Baraka Mebel" />
        </div>
        <div>
          <label className="label" htmlFor="full_name">Ism-familiyangiz</label>
          <input id="full_name" name="full_name" required className="input" />
        </div>
        <div>
          <label className="label" htmlFor="phone">Telefon</label>
          <input id="phone" name="phone" type="tel" className="input" placeholder="+998 90 123 45 67" />
        </div>

        {state.error && <p className="text-sm text-red-600">{state.error}</p>}

        <button className="btn w-full" disabled={pending}>
          {pending ? "Ochilmoqda..." : "Kompaniyani ochish"}
        </button>
      </form>
    </main>
  );
}
