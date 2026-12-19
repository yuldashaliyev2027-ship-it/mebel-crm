"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { addLeadNote, type NoteState } from "../actions";

export function NoteForm({ leadId }: { leadId: string }) {
  const [state, action, pending] = useActionState<NoteState, FormData>(addLeadNote.bind(null, leadId), {});
  const [kind, setKind] = useState<"call" | "note">("call");
  const formRef = useRef<HTMLFormElement>(null);

  // Muvaffaqiyatli saqlangach formani tozalash
  useEffect(() => {
    if (state.ok) formRef.current?.reset();
  }, [state.ok]);

  return (
    <form ref={formRef} action={action} className="card space-y-3">
      <div className="flex gap-1 rounded-lg bg-slate-100 p-1 text-sm">
        {(["call", "note"] as const).map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => setKind(k)}
            className={`flex-1 rounded-md py-1 ${kind === k ? "bg-white font-medium shadow-sm" : "text-slate-600"}`}
          >
            {k === "call" ? "☎ Qo'ng'iroq" : "✎ Izoh"}
          </button>
        ))}
      </div>
      <input type="hidden" name="kind" value={kind} />
      <textarea
        name="body"
        rows={3}
        required
        className="input"
        placeholder={kind === "call" ? "Nima gaplashdingiz? Masalan: narx yubordim, oilasi bilan maslahatlashadi" : "Izoh..."}
      />
      <div>
        <label className="label" htmlFor="note_next">Keyingi aloqa (ixtiyoriy)</label>
        <input id="note_next" name="next_contact_at" type="datetime-local" className="input" />
      </div>
      {state.error && <p className="text-sm text-red-600">{state.error}</p>}
      <button className="btn w-full" disabled={pending}>{pending ? "Saqlanmoqda..." : "Qo'shish"}</button>
    </form>
  );
}
