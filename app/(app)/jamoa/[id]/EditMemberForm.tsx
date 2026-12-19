"use client";

import { useActionState, useState, useTransition } from "react";
import { PermissionPicker } from "@/components/PermissionPicker";
import type { Role } from "@/lib/permissions";
import { resetMemberPassword, updateMember, type UpdateMemberState } from "../actions";

export function EditMemberForm({
  memberId,
  isOwner,
  initial,
}: {
  memberId: string;
  isOwner: boolean;
  initial: { full_name: string; phone: string | null; role: Role; permissions: string[] };
}) {
  const [state, action, pending] = useActionState<UpdateMemberState, FormData>(
    updateMember.bind(null, memberId),
    {},
  );
  const [reset, setReset] = useState<{ password?: string; error?: string }>({});
  const [resetting, startReset] = useTransition();

  return (
    <>
      <form action={action} className="card space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="full_name">Ism-familiya</label>
            <input id="full_name" name="full_name" defaultValue={initial.full_name} required className="input" />
          </div>
          <div>
            <label className="label" htmlFor="phone">Telefon</label>
            <input id="phone" name="phone" defaultValue={initial.phone ?? ""} className="input" />
          </div>
        </div>

        {isOwner ? (
          <>
            <input type="hidden" name="role" value="owner" />
            <p className="text-sm text-slate-600">Kompaniya egasi barcha bo&apos;limlarni ko&apos;radi.</p>
          </>
        ) : (
          <PermissionPicker
            initialRole={initial.role as Exclude<Role, "owner">}
            initialPermissions={initial.permissions}
          />
        )}

        {state.error && <p className="text-sm text-red-600">{state.error}</p>}
        {state.saved && <p className="text-sm text-emerald-700">Saqlandi</p>}

        <button className="btn" disabled={pending}>{pending ? "Saqlanmoqda..." : "Saqlash"}</button>
      </form>

      {!isOwner && (
        <section className="card space-y-2">
          <h2 className="font-semibold">Parolni tiklash</h2>
          <p className="text-sm text-slate-600">Yangi vaqtinchalik parol yaratiladi, eskisi ishlamay qoladi.</p>
          {reset.password && (
            <p className="rounded-lg bg-slate-100 p-3 font-mono text-sm">Yangi parol: {reset.password}</p>
          )}
          {reset.error && <p className="text-sm text-red-600">{reset.error}</p>}
          <button
            type="button"
            className="btn-ghost"
            disabled={resetting}
            onClick={() => startReset(async () => setReset(await resetMemberPassword(memberId)))}
          >
            {resetting ? "Kuting..." : "Parolni tiklash"}
          </button>
        </section>
      )}
    </>
  );
}
