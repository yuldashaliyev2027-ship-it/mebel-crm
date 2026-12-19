"use client";

import { useState } from "react";
import { LOST_REASONS } from "@/lib/leads";

export function LostReasonDialog({
  name,
  reasons = LOST_REASONS,
  onCancel,
  onConfirm,
}: {
  name: string;
  reasons?: string[];
  onCancel: () => void;
  /** Xato bo'lsa matnini qaytaradi */
  onConfirm: (reason: string) => Promise<string | undefined | void>;
}) {
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (reason.trim().length < 2) {
      setError("Sababini yozing — keyin tahlil qilamiz, nega sotuv yo'qolyapti");
      return;
    }
    setBusy(true);
    const err = await onConfirm(reason.trim());
    setBusy(false);
    if (err) setError(err);
  }

  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="lost-title"
      onClick={onCancel}
    >
      <form onSubmit={submit} className="card w-full max-w-md space-y-3" onClick={(e) => e.stopPropagation()}>
        <h2 id="lost-title" className="font-semibold">{name} — nega yo&apos;qotildi?</h2>
        <div className="flex flex-wrap gap-2">
          {reasons.map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setReason(r)}
              className={`rounded-full border px-3 py-1 text-sm ${
                reason === r ? "border-rose-500 bg-rose-50 text-rose-700" : "border-slate-300 hover:bg-slate-50"
              }`}
            >
              {r}
            </button>
          ))}
        </div>
        <textarea
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          rows={2}
          className="input"
          placeholder="Yoki o'zingiz yozing..."
          autoFocus
        />
        {error && <p className="text-sm text-red-600">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-ghost" onClick={onCancel}>Bekor</button>
          <button className="btn bg-rose-600 hover:bg-rose-700" disabled={busy}>
            {busy ? "Saqlanmoqda..." : "Yo'qotildi deb belgilash"}
          </button>
        </div>
      </form>
    </div>
  );
}
