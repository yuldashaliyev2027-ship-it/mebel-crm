"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { STAGES, type LeadStage } from "@/lib/leads";
import { loseLead, moveLead, winLead } from "../actions";
import { LostReasonDialog } from "../LostReasonDialog";

const OPEN: LeadStage[] = ["new", "contacted", "offer"];

export function StageActions({
  leadId,
  name,
  stage,
  reasons,
  canOrder = false,
  hasPhone = true,
}: {
  leadId: string;
  name: string;
  stage: LeadStage;
  reasons?: string[];
  canOrder?: boolean;
  hasPhone?: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [losing, setLosing] = useState(false);

  const run = (fn: () => Promise<{ error?: string }>) =>
    start(async () => {
      setError(null);
      const res = await fn();
      if (res.error) setError(res.error);
      else router.refresh();
    });

  const closed = stage === "won" || stage === "lost";

  return (
    <div className="card flex flex-wrap items-center gap-2 py-3">
      {/* Bosqich chizig'i */}
      <ol className="flex flex-1 flex-wrap items-center gap-1 text-sm">
        {STAGES.filter((s) => OPEN.includes(s.key)).map((s, i) => {
          const reached = closed || OPEN.indexOf(stage) >= i;
          return (
            <li key={s.key}>
              <button
                type="button"
                disabled={pending || s.key === stage}
                onClick={() => run(() => moveLead(leadId, s.key))}
                className={`rounded-full px-3 py-1 ${
                  s.key === stage
                    ? "bg-ink text-white"
                    : reached
                      ? "bg-slate-200 text-slate-700 hover:bg-slate-300"
                      : "border border-slate-300 text-slate-600 hover:bg-slate-50"
                }`}
                title={closed ? "Lidni qayta ochish" : undefined}
              >
                {s.label}
              </button>
            </li>
          );
        })}
      </ol>

      {!closed && (
        <div className="flex gap-2">
          {canOrder ? (
            <button
              type="button"
              disabled={pending}
              className="btn bg-emerald-600 hover:bg-emerald-700"
              onClick={() =>
                hasPhone
                  ? router.push(`/buyurtmalar/yangi?lid=${leadId}`)
                  : setError("Buyurtma ochish uchun avval mijoz telefonini kiriting")
              }
            >
              ✓ Tasdiqlash → Buyurtma
            </button>
          ) : (
            <button
              type="button"
              disabled={pending}
              className="btn bg-emerald-600 hover:bg-emerald-700"
              onClick={() => confirm(`${name} — sotuv yopildimi? Mijoz kartasi yaratiladi.`) && run(() => winLead(leadId))}
            >
              Tasdiqlandi
            </button>
          )}
          <button type="button" disabled={pending} className="btn-ghost text-rose-700" onClick={() => setLosing(true)}>
            Yo&apos;qotildi
          </button>
        </div>
      )}

      {error && <p className="w-full text-sm text-red-600">{error}</p>}

      {losing && (
        <LostReasonDialog
          name={name}
          reasons={reasons}
          onCancel={() => setLosing(false)}
          onConfirm={async (reason) => {
            const res = await loseLead(leadId, reason);
            if (res.error) return res.error;
            setLosing(false);
            router.refresh();
          }}
        />
      )}
    </div>
  );
}
