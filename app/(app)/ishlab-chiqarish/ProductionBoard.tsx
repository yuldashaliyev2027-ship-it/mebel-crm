"use client";

import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import {
  dueText,
  dueTone,
  PRODUCTION_STAGES,
  TONE_CLASS,
  type ProductionStage,
} from "@/lib/production";
import type { OrderStatus } from "@/lib/orders";
import { setStage } from "./actions";

export type BoardOrder = {
  id: string;
  number: string;
  status: OrderStatus;
  deadline: string | null;
  factory_due: string | null;
  factory_id: string | null;
  factory_name: string | null;
  current_stage: ProductionStage | null;
  days_in_stage: number | null;
  factory_days_left: number | null;
  deadline_days_left: number | null;
  items_summary: string | null;
};

type Col = { key: ProductionStage | "queue"; label: string };
const COLUMNS: Col[] = [{ key: "queue", label: "Navbatda" }, ...PRODUCTION_STAGES.map((s) => ({ key: s.key, label: s.short }))];

export function ProductionBoard({ orders: initial, canEdit }: { orders: BoardOrder[]; canEdit: boolean }) {
  const [orders, setOrders] = useState(initial);
  const [dragId, setDragId] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [, start] = useTransition();

  useEffect(() => setOrders(initial), [initial]);

  function move(o: BoardOrder, to: ProductionStage) {
    if (o.current_stage === to) return;
    if (to === "ready" && !confirm(`${o.number} tayyormi? Buyurtma "Sifat nazorati"ga o'tadi.`)) return;
    const prev = orders;
    setOrders((os) => os.map((x) => (x.id === o.id ? { ...x, current_stage: to, days_in_stage: 0 } : x)));
    setError(null);
    start(async () => {
      const res = await setStage(o.id, to);
      if (res.error) {
        setOrders(prev);
        setError(res.error);
      }
    });
  }

  return (
    <>
      {error && <p className="mb-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      <div className="flex gap-3 overflow-x-auto pb-4">
        {COLUMNS.map((col) => {
          const items = orders.filter((o) => (o.current_stage ?? "queue") === col.key);
          const droppable = canEdit && col.key !== "queue";
          return (
            <section
              key={col.key}
              className={`flex w-64 shrink-0 flex-col rounded-xl bg-slate-100 ${over === col.key ? "ring-2 ring-brand-600" : ""}`}
              onDragOver={(e) => {
                if (!droppable || !dragId) return;
                e.preventDefault();
                setOver(col.key);
              }}
              onDragLeave={() => setOver(null)}
              onDrop={(e) => {
                e.preventDefault();
                setOver(null);
                const o = orders.find((x) => x.id === dragId);
                setDragId(null);
                if (o && col.key !== "queue") move(o, col.key);
              }}
            >
              <header className="flex items-center justify-between px-3 py-2 text-sm font-semibold">
                {col.label}
                <span className="text-slate-500">{items.length}</span>
              </header>
              <div className="flex min-h-24 flex-col gap-2 px-2 pb-2">
                {items.map((o) => {
                  const tone = o.current_stage === "ready" ? null : dueTone(o.factory_days_left);
                  return (
                    <article
                      key={o.id}
                      draggable={canEdit}
                      onDragStart={() => setDragId(o.id)}
                      onDragEnd={() => setDragId(null)}
                      className={`rounded-lg border bg-white p-3 text-sm shadow-sm ${
                        tone === "late" ? "border-rose-300" : "border-slate-200"
                      } ${canEdit ? "cursor-grab" : ""} ${dragId === o.id ? "opacity-40" : ""}`}
                    >
                      <Link href={`/buyurtmalar/${o.id}`} className="font-medium hover:text-brand-600">
                        {o.number}
                      </Link>
                      {o.items_summary && <p className="mt-0.5 line-clamp-2 text-slate-600">{o.items_summary}</p>}
                      <div className="mt-2 flex flex-wrap gap-1.5 text-xs">
                        {o.factory_name && <span className="rounded bg-slate-100 px-1.5 py-0.5">{o.factory_name}</span>}
                        {tone && (
                          <span className={`rounded px-1.5 py-0.5 ${TONE_CLASS[tone]}`} title="Zavod muddati">
                            Zavod: {dueText(o.factory_days_left)}
                          </span>
                        )}
                        {o.current_stage && o.current_stage !== "ready" && (o.days_in_stage ?? 0) >= 3 && (
                          <span className="rounded bg-amber-50 px-1.5 py-0.5 text-amber-800">
                            {o.days_in_stage} kundan beri shu bosqichda
                          </span>
                        )}
                      </div>
                      {o.deadline && (
                        <p className={`mt-1 text-xs ${(o.deadline_days_left ?? 1) < 0 ? "text-rose-600" : "text-slate-500"}`}>
                          Mijozga: {o.deadline}
                        </p>
                      )}
                      {canEdit && (
                        <select
                          aria-label="Bosqichni o'zgartirish"
                          className="mt-2 w-full rounded border border-slate-200 bg-slate-50 px-2 py-1 text-xs md:hidden"
                          value={o.current_stage ?? ""}
                          onChange={(e) => e.target.value && move(o, e.target.value as ProductionStage)}
                        >
                          <option value="" disabled>Navbatda</option>
                          {PRODUCTION_STAGES.map((s) => (
                            <option key={s.key} value={s.key}>{s.label}</option>
                          ))}
                        </select>
                      )}
                    </article>
                  );
                })}
                {items.length === 0 && <p className="py-4 text-center text-xs text-slate-400">Bo&apos;sh</p>}
              </div>
            </section>
          );
        })}
      </div>
    </>
  );
}
