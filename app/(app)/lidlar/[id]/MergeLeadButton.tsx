"use client";

import { useState, useTransition } from "react";
import { mergeLeads } from "../../mijozlar/actions";

/** Ikki bosqichli tugma: avval "Shu lidga qo'shish", keyin "Ha, birlashtir" */
export function MergeLeadButton({ keepId, dropId }: { keepId: string; dropId: string }) {
  const [ask, setAsk] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  if (!ask) {
    return (
      <button type="button" className="btn-ghost py-1" onClick={() => setAsk(true)}>
        Shu lidga qo&apos;shish
      </button>
    );
  }
  return (
    <span className="flex items-center gap-2">
      {error && <span className="text-red-600">{error}</span>}
      <button
        type="button"
        className="btn py-1"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await mergeLeads(keepId, dropId);
            if (r?.error) setError(r.error);
          })
        }
      >
        {pending ? "Birlashtirilmoqda..." : "Ha, birlashtir"}
      </button>
      <button type="button" className="btn-ghost py-1" onClick={() => setAsk(false)} disabled={pending}>
        Yo&apos;q
      </button>
    </span>
  );
}
