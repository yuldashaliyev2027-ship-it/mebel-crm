"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { PermissionPicker } from "@/components/PermissionPicker";
import { createMember, type CreateMemberState } from "../actions";

export function NewMemberForm() {
  const [state, action, pending] = useActionState<CreateMemberState, FormData>(createMember, {});
  const [copied, setCopied] = useState(false);

  if (state.done) {
    const { fullName, email, password } = state.done;
    const text = `Mebel CRM'ga kirish\nManzil: ${typeof window !== "undefined" ? window.location.origin : ""}/kirish\nEmail: ${email}\nVaqtinchalik parol: ${password}`;
    return (
      <div className="card space-y-4">
        <h2 className="font-semibold">{fullName} qo&apos;shildi</h2>
        <p className="text-sm text-slate-600">
          Kirish ma&apos;lumotini xodimga yuboring. Parol faqat hozir ko&apos;rinadi — keyin uni faqat
          tiklash mumkin.
        </p>
        <pre className="rounded-lg bg-slate-100 p-3 text-sm whitespace-pre-wrap">{text}</pre>
        <div className="flex gap-2">
          <button
            type="button"
            className="btn"
            onClick={() => navigator.clipboard.writeText(text).then(() => setCopied(true))}
          >
            {copied ? "Nusxa olindi" : "Nusxa olish"}
          </button>
          <Link href="/jamoa" className="btn-ghost">Jamoaga qaytish</Link>
        </div>
      </div>
    );
  }

  return (
    <form action={action} className="card space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="full_name">Ism-familiya</label>
          <input id="full_name" name="full_name" required className="input" />
        </div>
        <div>
          <label className="label" htmlFor="email">Email (kirish uchun)</label>
          <input id="email" name="email" type="email" required className="input" />
        </div>
        <div>
          <label className="label" htmlFor="phone">Telefon (ixtiyoriy)</label>
          <input id="phone" name="phone" type="tel" className="input" placeholder="+998 90 123 45 67" />
        </div>
      </div>

      <PermissionPicker />

      <p className="text-xs text-slate-500">
        Vaqtinchalik parol avtomatik yaratiladi va bir marta ko&apos;rsatiladi.
      </p>

      {state.error && <p className="text-sm text-red-600">{state.error}</p>}

      <div className="flex gap-2">
        <button className="btn" disabled={pending}>{pending ? "Saqlanmoqda..." : "Saqlash"}</button>
        <Link href="/jamoa" className="btn-ghost">Bekor</Link>
      </div>
    </form>
  );
}
