"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import {
  dueText,
  dueTone,
  MAX_PHOTO_BYTES,
  nextStage,
  PRODUCTION_STAGES,
  STAGE_LABEL,
  TONE_CLASS,
  type ProductionStage,
} from "@/lib/production";
import { setFactoryDue, setStage } from "../../ishlab-chiqarish/actions";

export type StageEntry = {
  id: string;
  stage: ProductionStage;
  started_at: string;
  finished_at: string | null;
  note: string | null;
  by_factory: boolean;
  author: string | null;
  photos: string[]; // vaqtinchalik havolalar
};

const fmt = (iso: string) =>
  new Date(iso).toLocaleString("uz-UZ", { timeZone: "Asia/Tashkent", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

export function ProductionPanel({
  orderId,
  companyId,
  history,
  factoryDue,
  factoryDaysLeft,
  canEdit,
  active,
}: {
  orderId: string;
  companyId: string;
  history: StageEntry[];
  factoryDue: string | null;
  factoryDaysLeft: number | null;
  canEdit: boolean;
  /** Buyurtma zavodda (yuborilgan / ishlab chiqarishda / tayyor) */
  active: boolean;
}) {
  const router = useRouter();
  const current = history.find((h) => !h.finished_at)?.stage ?? null;
  const [stage, setStageValue] = useState<ProductionStage>(nextStage(current) ?? current ?? "measure");
  const [note, setNote] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const tone = current === "ready" ? null : dueTone(factoryDaysLeft);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (file && file.size > MAX_PHOTO_BYTES) {
      setError("Rasm 10 MB dan katta");
      return;
    }
    start(async () => {
      let path: string | null = null;
      if (file) {
        const ext = file.name.split(".").pop()?.toLowerCase() ?? "jpg";
        path = `${companyId}/stages/${crypto.randomUUID()}.${ext}`;
        const { error: upErr } = await createClient().storage.from("order-files").upload(path, file);
        if (upErr) {
          setError(`Rasm yuklanmadi: ${upErr.message}`);
          return;
        }
      }
      const res = await setStage(orderId, stage, note, path);
      if (res.error) setError(res.error);
      else {
        setNote("");
        setFile(null);
        router.refresh();
      }
    });
  }

  return (
    <section className="card space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-semibold">
          Ishlab chiqarish{current && <>: <span className="text-brand-600">{STAGE_LABEL[current]}</span></>}
        </h2>
        <div className="flex items-center gap-2 text-sm">
          <span className="text-slate-600">Zavod muddati:</span>
          {canEdit ? (
            <input
              type="date"
              defaultValue={factoryDue ?? ""}
              className="input w-auto py-1"
              aria-label="Zavod muddati"
              onChange={(e) =>
                start(async () => {
                  const res = await setFactoryDue(orderId, e.target.value || null);
                  if (res.error) setError(res.error);
                  else router.refresh();
                })
              }
            />
          ) : (
            <b>{factoryDue ?? "—"}</b>
          )}
          {tone && <span className={`rounded px-2 py-0.5 text-xs ${TONE_CLASS[tone]}`}>{dueText(factoryDaysLeft)}</span>}
        </div>
      </div>

      {/* Bosqichlar chizig'i */}
      <ol className="flex flex-wrap gap-1 text-xs">
        {PRODUCTION_STAGES.map((s) => {
          const done = history.some((h) => h.stage === s.key && h.finished_at);
          const now = current === s.key;
          return (
            <li
              key={s.key}
              className={`rounded-full px-3 py-1 ${
                now ? "bg-brand-600 text-white" : done ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-500"
              }`}
            >
              {done && !now ? "✓ " : ""}
              {s.short}
            </li>
          );
        })}
      </ol>

      {canEdit && active && (
        <form onSubmit={submit} className="grid gap-3 rounded-lg bg-slate-50 p-3 sm:grid-cols-4">
          <div>
            <label className="text-xs text-slate-500" htmlFor="ps_stage">Bosqich</label>
            <select
              id="ps_stage"
              className="input"
              value={stage}
              onChange={(e) => setStageValue(e.target.value as ProductionStage)}
            >
              {PRODUCTION_STAGES.map((s) => (
                <option key={s.key} value={s.key}>
                  {s.label}
                  {s.key === current ? " (hozirgi — izoh qo'shish)" : ""}
                </option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="text-xs text-slate-500" htmlFor="ps_note">Izoh</label>
            <input id="ps_note" className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Masalan: fasad bo'yoqqa ketdi" />
          </div>
          <div>
            <label className="text-xs text-slate-500" htmlFor="ps_photo">Rasm</label>
            <input
              id="ps_photo"
              type="file"
              accept="image/*"
              capture="environment"
              className="w-full text-xs"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            />
          </div>
          <div className="sm:col-span-4">
            <button className="btn" disabled={pending}>{pending ? "Saqlanmoqda..." : "Saqlash"}</button>
          </div>
        </form>
      )}

      {error && <p className="text-sm text-red-600">{error}</p>}

      {history.length > 0 ? (
        <ol className="space-y-3">
          {history.map((h) => (
            <li key={h.id} className="flex gap-3 text-sm">
              <span className={`mt-1 h-2.5 w-2.5 shrink-0 rounded-full ${h.finished_at ? "bg-emerald-500" : "bg-brand-600"}`} />
              <div className="min-w-0 flex-1">
                <p>
                  <b>{STAGE_LABEL[h.stage]}</b>{" "}
                  <span className="text-xs text-slate-500">
                    {fmt(h.started_at)} · {h.by_factory ? "zavod" : (h.author ?? "—")}
                  </span>
                </p>
                {h.note && <p className="whitespace-pre-wrap text-slate-700">{h.note}</p>}
                {h.photos.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {h.photos.map((u) => (
                      <a key={u} href={u} target="_blank" rel="noopener noreferrer">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={u} alt={`${STAGE_LABEL[h.stage]} rasmi`} className="h-20 w-20 rounded-lg object-cover" />
                      </a>
                    ))}
                  </div>
                )}
              </div>
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-sm text-slate-500">
          {active ? "Zavod hali ishni boshlamagan." : "Buyurtma zavodga yuborilgach bosqichlar shu yerda ko'rinadi."}
        </p>
      )}
    </section>
  );
}
