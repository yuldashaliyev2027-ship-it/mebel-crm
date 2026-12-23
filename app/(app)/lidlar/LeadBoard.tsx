"use client";

import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import {
  contactLabel,
  formatPhone,
  isOpenStage,
  formatSum,
  SOURCE_LABEL,
  STAGES,
  type LeadSource,
  type LeadStage,
} from "@/lib/leads";
import { loseLead, moveLead, winLead } from "./actions";
import { useRouter } from "next/navigation";
import { LostReasonDialog } from "./LostReasonDialog";

export type BoardLead = {
  id: string;
  full_name: string;
  is_test?: boolean;
  phone: string | null;
  source: LeadSource;
  stage: LeadStage;
  interest: string | null;
  budget: number | null;
  next_contact_at: string | null;
  lost_reason: string | null;
  assignee: string | null;
};

export function LeadBoard({
  leads: initial,
  canEdit,
  canOrder = false,
  reasons,
}: {
  leads: BoardLead[];
  canEdit: boolean;
  canOrder?: boolean;
  reasons?: string[];
}) {
  const router = useRouter();
  const [leads, setLeads] = useState(initial);
  const [dragId, setDragId] = useState<string | null>(null);
  const [overStage, setOverStage] = useState<LeadStage | null>(null);
  const [losing, setLosing] = useState<BoardLead | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  // Server yangi ma'lumot yuborsa (filtr, revalidate) — doskani yangilaymiz
  useEffect(() => setLeads(initial), [initial]);

  function move(lead: BoardLead, to: LeadStage) {
    if (lead.stage === to) return;
    if (to === "lost") {
      setLosing(lead);
      return;
    }
    if ((to === "converted" || to === "won") && lead.is_test) {
      setError("TEST lididan haqiqiy savdo ochilmaydi.");
      return;
    }
    if (to === "converted" && !canOrder) {
      setError("Buyurtmaga aylantirish uchun buyurtma ochish huquqi kerak");
      return;
    }
    if ((to === "won" || to === "converted") && canOrder) {
      // Tasdiqlangan lid → buyurtma formasi (saqlanganda lid o'zi "Tasdiqlandi"ga o'tadi)
      if (!lead.phone) {
        setError(`${lead.full_name}: buyurtma ochish uchun avval telefon raqamini kiriting`);
        return;
      }
      router.push(`/buyurtmalar/yangi?lid=${lead.id}`);
      return;
    }
    if (to === "won" && !confirm(`${lead.full_name} — sotuv yopildimi? Mijoz kartasi yaratiladi.`)) return;

    const prev = leads;
    setLeads((ls) => ls.map((l) => (l.id === lead.id ? { ...l, stage: to } : l)));
    setError(null);
    startTransition(async () => {
      const res = to === "won" ? await winLead(lead.id) : await moveLead(lead.id, to);
      if (res.error) {
        setLeads(prev);
        setError(res.error);
      }
    });
  }

  async function confirmLost(reason: string) {
    if (!losing) return;
    const lead = losing;
    const res = await loseLead(lead.id, reason);
    if (res.error) return res.error;
    setLeads((ls) =>
      ls.map((l) => (l.id === lead.id ? { ...l, stage: "lost", lost_reason: reason } : l)),
    );
    setLosing(null);
  }

  return (
    <>
      {error && <p className="mb-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      <div className="flex gap-3 overflow-x-auto pb-4">
        {STAGES.map((st) => {
          const items = leads.filter((l) => l.stage === st.key);
          const total = items.reduce((a, l) => a + (l.budget ?? 0), 0);
          return (
            <section
              key={st.key}
              className={`flex w-72 shrink-0 flex-col rounded-xl ${st.col} ${
                overStage === st.key ? "ring-2 ring-brand-600" : ""
              }`}
              onDragOver={(e) => {
                if (!canEdit || !dragId) return;
                e.preventDefault();
                setOverStage(st.key);
              }}
              onDragLeave={() => setOverStage(null)}
              onDrop={(e) => {
                e.preventDefault();
                setOverStage(null);
                const lead = leads.find((l) => l.id === dragId);
                setDragId(null);
                if (lead) move(lead, st.key);
              }}
            >
              <header className="flex items-center justify-between px-3 py-2">
                <span className="flex items-center gap-2 text-sm font-semibold">
                  <span className={`h-2 w-2 rounded-full ${st.dot}`} />
                  {st.label}
                  <span className="text-slate-500">{items.length}</span>
                </span>
                {total > 0 && <span className="text-xs text-slate-500">{formatSum(total)}</span>}
              </header>

              <div className="flex min-h-24 flex-col gap-2 px-2 pb-2">
                {items.map((l) => (
                  <LeadCard
                    key={l.id}
                    lead={l}
                    draggable={canEdit}
                    dragging={dragId === l.id}
                    onDragStart={() => setDragId(l.id)}
                    onDragEnd={() => setDragId(null)}
                    onMove={canEdit ? (to) => move(l, to) : undefined}
                  />
                ))}
                {items.length === 0 && (
                  <p className="px-1 py-4 text-center text-xs text-slate-400">Bo&apos;sh</p>
                )}
              </div>
            </section>
          );
        })}
      </div>

      {losing && (
        <LostReasonDialog
          name={losing.full_name}
          reasons={reasons}
          onCancel={() => setLosing(null)}
          onConfirm={confirmLost}
        />
      )}
    </>
  );
}

function LeadCard({
  lead,
  draggable,
  dragging,
  onDragStart,
  onDragEnd,
  onMove,
}: {
  lead: BoardLead;
  draggable: boolean;
  dragging: boolean;
  onDragStart: () => void;
  onDragEnd: () => void;
  onMove?: (to: LeadStage) => void;
}) {
  const contact = isOpenStage(lead.stage) ? contactLabel(lead.next_contact_at) : null;
  const tone =
    contact?.tone === "late"
      ? "text-rose-700 bg-rose-50"
      : contact?.tone === "today"
        ? "text-amber-800 bg-amber-50"
        : "text-slate-600 bg-slate-100";

  return (
    <article
      draggable={draggable}
      onDragStart={(e) => {
        e.dataTransfer.effectAllowed = "move";
        onDragStart();
      }}
      onDragEnd={onDragEnd}
      className={`rounded-lg border border-slate-200 bg-white p-3 text-sm shadow-sm ${
        draggable ? "cursor-grab active:cursor-grabbing" : ""
      } ${dragging ? "opacity-40" : ""}`}
    >
      <Link href={`/lidlar/${lead.id}`} className="block font-medium hover:text-brand-600">
        {lead.full_name}
        {lead.is_test && (
          <span className="ml-1 rounded bg-slate-200 px-1 py-0.5 align-middle text-[10px] font-semibold text-slate-600">TEST</span>
        )}
      </Link>
      {lead.interest && <p className="mt-0.5 line-clamp-2 text-slate-600">{lead.interest}</p>}

      <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-600">{SOURCE_LABEL[lead.source]}</span>
        {lead.budget ? <span className="text-slate-600">{formatSum(lead.budget)}</span> : null}
        {contact && <span className={`rounded px-1.5 py-0.5 ${tone}`}>{contact.text}</span>}
      </div>

      {lead.stage === "lost" && lead.lost_reason && (
        <p className="mt-1 text-xs text-rose-700">Sabab: {lead.lost_reason}</p>
      )}

      <div className="mt-2 flex items-center justify-between gap-2 text-xs text-slate-500">
        <span className="truncate">{lead.assignee ?? "Biriktirilmagan"}</span>
        {lead.phone && (
          <a href={`tel:${lead.phone}`} className="shrink-0 text-brand-600 hover:underline">
            {formatPhone(lead.phone)}
          </a>
        )}
      </div>

      {/* Telefonda sudrash noqulay — bosqichni ro'yxatdan tanlash */}
      {onMove && (
        <select
          aria-label="Bosqichni o'zgartirish"
          className="mt-2 w-full rounded border border-slate-200 bg-slate-50 px-2 py-1 text-xs md:hidden"
          value={lead.stage}
          onChange={(e) => onMove(e.target.value as LeadStage)}
        >
          {STAGES.map((s) => (
            <option key={s.key} value={s.key}>{s.label}</option>
          ))}
        </select>
      )}
    </article>
  );
}
