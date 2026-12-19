"use client";

import Link from "next/link";
import { useActionState } from "react";
import { connectFbPage, type MetaFormState } from "./actions";

export function FbPageConnectForm({
  pageId,
  forms,
  members,
  selected,
  assignee,
}: {
  pageId: string;
  forms: { id: string; name: string; status: string }[];
  members: { id: string; full_name: string }[];
  selected: string[];
  assignee: string | null;
}) {
  const [state, action, pending] = useActionState<MetaFormState, FormData>(connectFbPage.bind(null, pageId), {});
  const active = forms.filter((f) => f.status === "ACTIVE");
  const other = forms.filter((f) => f.status !== "ACTIVE");

  return (
    <form action={action} className="space-y-4">
      <div>
        <p className="label">Qaysi formalardan lid olinsin</p>
        {forms.length === 0 ? (
          <p className="text-sm text-slate-500">
            Bu sahifada hali lid formasi yo&apos;q. Baribir ulashingiz mumkin — keyin yaratilgan formalar ham keladi.
          </p>
        ) : (
          <div className="max-h-72 space-y-1 overflow-y-auto rounded-lg border border-slate-200 p-2">
            {[...active, ...other].map((f) => (
              <label key={f.id} className="flex items-center gap-2 rounded px-2 py-1.5 text-sm hover:bg-slate-50">
                <input type="checkbox" name="form_ids" value={f.id} defaultChecked={selected.includes(f.id)} />
                <span className={f.status === "ACTIVE" ? "" : "text-slate-400"}>{f.name}</span>
                {f.status !== "ACTIVE" && <span className="text-xs text-slate-400">(arxiv)</span>}
              </label>
            ))}
          </div>
        )}
        <p className="mt-1 text-xs text-slate-500">Hech biri belgilanmasa — sahifadagi barcha formalardan keladi.</p>
      </div>

      <div className="max-w-sm">
        <label className="label" htmlFor="fb_assignee">Lidlar kimga tushsin</label>
        <select id="fb_assignee" name="default_assignee" className="input" defaultValue={assignee ?? ""}>
          <option value="">Hech kimga (hamma ko&apos;radi)</option>
          {members.map((m) => (
            <option key={m.id} value={m.id}>{m.full_name}</option>
          ))}
        </select>
      </div>

      <p className="rounded-lg bg-slate-50 p-3 text-xs text-slate-600">
        Maydonlar o&apos;zi moslanadi: ism → Mijoz ismi, telefon → Telefon, qolgan savollar javobi bilan → &quot;Nima so&apos;radi&quot;.
      </p>

      {state.error && <p className="rounded-lg bg-rose-50 p-3 text-sm text-rose-800">{state.error}</p>}
      <div className="flex gap-2">
        <button className="btn" disabled={pending}>{pending ? "Ulanmoqda..." : "Saqlash"}</button>
        <Link href="/integratsiyalar" className="btn-ghost">Bekor</Link>
      </div>
    </form>
  );
}
