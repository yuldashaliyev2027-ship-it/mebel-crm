"use client";

import Link from "next/link";
import { useActionState, useState, useTransition } from "react";
import { SOURCES, STAGE_LABEL, type LeadSource } from "@/lib/leads";
import { checkDuplicate, type Duplicate, type LeadFormState } from "./actions";

export type LeadFormValues = {
  full_name: string;
  phone: string | null;
  source: LeadSource;
  interest: string | null;
  budget: number | null;
  /** "YYYY-MM-DDTHH:mm" Toshkent vaqtida */
  next_contact_local: string;
  assigned_to: string | null;
};

const EMPTY: LeadFormValues = {
  full_name: "",
  phone: "",
  source: "instagram",
  interest: "",
  budget: null,
  next_contact_local: "",
  assigned_to: null,
};

export function LeadForm({
  action: serverAction,
  initial = EMPTY,
  staff,
  currentLeadId,
  submitLabel = "Saqlash",
  cancelHref = "/lidlar",
}: {
  action: (prev: LeadFormState & { saved?: boolean }, fd: FormData) => Promise<LeadFormState & { saved?: boolean }>;
  initial?: LeadFormValues;
  /** Bo'sh bo'lsa — biriktirish maydoni ko'rsatilmaydi (lid o'ziga yoziladi) */
  staff: { id: string; full_name: string }[];
  currentLeadId?: string;
  submitLabel?: string;
  cancelHref?: string;
}) {
  const [state, action, pending] = useActionState(serverAction, {});
  const [dups, setDups] = useState<Duplicate[]>([]);
  const [checking, startCheck] = useTransition();

  const others = dups.filter((d) => d.record_id !== currentLeadId);

  return (
    <form action={action} className="card space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="full_name">Mijoz ismi</label>
          <input id="full_name" name="full_name" defaultValue={initial.full_name} required className="input" />
        </div>
        <div>
          <label className="label" htmlFor="phone">Telefon</label>
          <input
            id="phone"
            name="phone"
            type="tel"
            inputMode="tel"
            defaultValue={initial.phone ?? ""}
            placeholder="90 123 45 67"
            className="input"
            onBlur={(e) => {
              const v = e.target.value;
              startCheck(async () => setDups(v.trim() ? await checkDuplicate(v) : []));
            }}
          />
          {checking && <p className="mt-1 text-xs text-slate-500">Tekshirilmoqda...</p>}
        </div>
      </div>

      {others.length > 0 && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          <p className="font-medium">Bu raqam bazada bor:</p>
          <ul className="mt-1 space-y-1">
            {others.map((d) => (
              <li key={d.kind + d.record_id}>
                {d.kind === "customer" ? "Mijoz" : "Lid"}: <b>{d.full_name}</b>
                {d.stage && <> · {STAGE_LABEL[d.stage]}</>}
                {d.kind === "lead" && (
                  <> · {d.is_mine ? "sizda" : d.assignee_name ? `${d.assignee_name}da` : "biriktirilmagan"}</>
                )}
                {d.kind === "lead" && d.can_open && (
                  <> · <Link href={`/lidlar/${d.record_id}`} className="underline">ochish</Link></>
                )}
              </li>
            ))}
          </ul>
          <p className="mt-1 text-xs">Ikki sotuvchi bitta mijozga qo&apos;ng&apos;iroq qilmasligi uchun avval kelishib oling.</p>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="source">Qayerdan keldi</label>
          <select id="source" name="source" defaultValue={initial.source} className="input">
            {SOURCES.map((s) => (
              <option key={s.key} value={s.key}>{s.label}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="budget">Taxminiy byudjet</label>
          <input
            id="budget"
            name="budget"
            defaultValue={initial.budget ?? ""}
            placeholder="15 000 000 yoki 15 mln"
            className="input"
          />
        </div>
      </div>

      <div>
        <label className="label" htmlFor="interest">Nima so&apos;radi</label>
        <textarea
          id="interest"
          name="interest"
          rows={3}
          defaultValue={initial.interest ?? ""}
          placeholder="Masalan: oshxona mebeli 3.2 m, oq rang, MDF fasad, Chilonzorga"
          className="input"
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="next_contact_at">Keyingi aloqa</label>
          <input
            id="next_contact_at"
            name="next_contact_at"
            type="datetime-local"
            defaultValue={initial.next_contact_local}
            className="input"
          />
        </div>
        {staff.length > 0 && (
          <div>
            <label className="label" htmlFor="assigned_to">Mas&apos;ul sotuvchi</label>
            <select id="assigned_to" name="assigned_to" defaultValue={initial.assigned_to ?? ""} className="input">
              <option value="">Menga</option>
              {staff.map((s) => (
                <option key={s.id} value={s.id}>{s.full_name}</option>
              ))}
            </select>
          </div>
        )}
      </div>

      {state.error && <p className="text-sm text-red-600">{state.error}</p>}
      {state.saved && <p className="text-sm text-emerald-700">Saqlandi</p>}

      <div className="flex gap-2">
        <button className="btn" disabled={pending}>{pending ? "Saqlanmoqda..." : submitLabel}</button>
        <Link href={cancelHref} className="btn-ghost">Bekor</Link>
      </div>
    </form>
  );
}
