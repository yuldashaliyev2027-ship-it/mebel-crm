"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import {
  dueText,
  dueTone,
  nextStage,
  PRODUCTION_STAGES,
  STAGE_LABEL,
  TONE_CLASS,
  type ProductionStage,
} from "@/lib/production";
import { formatSize } from "@/lib/orders";
import { portalUpdate, type PortalState } from "./actions";

export type PortalOrder = {
  id: string;
  number: string;
  status: string;
  factory_due: string | null;
  current_stage: ProductionStage | null;
  stage_started_at: string | null;
  items: {
    title: string;
    width_mm: number | null;
    height_mm: number | null;
    depth_mm: number | null;
    material: string | null;
    color: string | null;
    qty: number;
    notes: string | null;
    sketch: string | null;
  }[];
  history: { stage: ProductionStage; started_at: string; note: string | null; photos: string[]; by_factory: boolean }[];
};

const daysLeft = (iso: string | null) => {
  if (!iso) return null;
  const today = new Date(Date.now() + 5 * 3_600_000).toISOString().slice(0, 10);
  return Math.round((Date.parse(iso) - Date.parse(today)) / 86_400_000);
};

export function PortalOrderCard({ token, order }: { token: string; order: PortalOrder }) {
  const [state, action, pending] = useActionState<PortalState, FormData>(
    portalUpdate.bind(null, token, order.id),
    {},
  );
  const suggested = nextStage(order.current_stage) ?? order.current_stage ?? "measure";
  const [stage, setStage] = useState<ProductionStage>(suggested);
  const [showHistory, setShowHistory] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state.ok) formRef.current?.reset();
  }, [state.ok]);
  useEffect(() => setStage(suggested), [suggested]);

  const left = daysLeft(order.factory_due);
  const tone = order.current_stage === "ready" ? null : dueTone(left);

  return (
    <article className="card space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold">{order.number}</h2>
          <p className="text-sm">
            Hozir: <b>{order.current_stage ? STAGE_LABEL[order.current_stage] : "Boshlanmagan"}</b>
          </p>
        </div>
        {order.factory_due && (
          <div className="text-right text-sm">
            <div className="text-xs text-slate-500">Topshirish</div>
            <div className="font-medium">{order.factory_due}</div>
            {tone && <span className={`rounded px-1.5 py-0.5 text-xs ${TONE_CLASS[tone]}`}>{dueText(left)}</span>}
          </div>
        )}
      </div>

      <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 text-sm">
        {order.items.map((i, idx) => (
          <li key={idx} className="space-y-1 p-3">
            <p className="font-medium">
              {i.title} {i.qty > 1 && <span className="text-slate-500">× {i.qty}</span>}
            </p>
            <p className="text-slate-600">
              {[formatSize(i.width_mm, i.height_mm, i.depth_mm), i.material, i.color].filter(Boolean).join(" · ") || "—"}
            </p>
            {i.notes && <p className="text-slate-600">{i.notes}</p>}
            {i.sketch && (
              <a href={i.sketch} target="_blank" rel="noopener noreferrer" className="text-sm text-brand-600 underline">
                Eskizni ochish
              </a>
            )}
          </li>
        ))}
      </ul>

      <form ref={formRef} action={action} className="space-y-3 rounded-lg bg-slate-50 p-3">
        <p className="text-sm font-medium">Bosqichni belgilash</p>
        <div className="grid grid-cols-3 gap-2">
          {PRODUCTION_STAGES.map((s) => (
            <label
              key={s.key}
              className={`cursor-pointer rounded-lg border px-2 py-2 text-center text-sm ${
                stage === s.key ? "border-brand-600 bg-brand-50 font-medium text-brand-700" : "border-slate-300 bg-white"
              }`}
            >
              <input
                type="radio"
                name="stage"
                value={s.key}
                checked={stage === s.key}
                onChange={() => setStage(s.key)}
                className="sr-only"
              />
              {s.short}
            </label>
          ))}
        </div>
        <input name="note" className="input" placeholder="Izoh (ixtiyoriy)" />
        <label className="block text-sm">
          <span className="text-slate-600">Rasm (ixtiyoriy)</span>
          <input name="photo" type="file" accept="image/*" capture="environment" className="mt-1 block w-full text-sm" />
        </label>
        {state.error && <p className="text-sm text-red-600">{state.error}</p>}
        {state.ok && !pending && <p className="text-sm text-emerald-700">Saqlandi, rahmat!</p>}
        <button className="btn w-full py-3 text-base" disabled={pending}>
          {pending ? "Yuborilmoqda..." : stage === order.current_stage ? "Izoh/rasm qo'shish" : `"${STAGE_LABEL[stage]}" deb belgilash`}
        </button>
      </form>

      {order.history.length > 0 && (
        <div>
          <button type="button" className="text-sm text-brand-600" onClick={() => setShowHistory((v) => !v)}>
            {showHistory ? "Tarixni yopish" : `Tarix (${order.history.length})`}
          </button>
          {showHistory && (
            <ol className="mt-2 space-y-2 text-sm">
              {order.history.map((h, idx) => (
                <li key={idx}>
                  <b>{STAGE_LABEL[h.stage]}</b>{" "}
                  <span className="text-xs text-slate-500">
                    {new Date(h.started_at).toLocaleString("uz-UZ", { timeZone: "Asia/Tashkent", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}
                    {h.by_factory ? " · zavod" : " · sotuvchi"}
                  </span>
                  {h.note && <p className="whitespace-pre-wrap text-slate-600">{h.note}</p>}
                  {h.photos.length > 0 && (
                    <div className="mt-1 flex gap-2">
                      {h.photos.map((u) => (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img key={u} src={u} alt="" className="h-16 w-16 rounded object-cover" />
                      ))}
                    </div>
                  )}
                </li>
              ))}
            </ol>
          )}
        </div>
      )}
    </article>
  );
}
