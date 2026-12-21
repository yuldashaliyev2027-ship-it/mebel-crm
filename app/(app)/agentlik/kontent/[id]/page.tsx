import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requirePerm } from "@/lib/session";
import { STAGES, STAGE_FIELD, STAGE_LABEL, FORMATS, PLATFORM_RULES, platformIssues, nextStage, type Stage, type Platform, type Format } from "@/lib/agency/content";
import { AgencyHeader, Flash, StageBadge, btnGreen, card, fmtDate } from "../../_ui";
import {
  saveStageAction, fillTemplateAction, advanceAction, approveContentAction, rejectContentAction, bossFactAction, metricsAction,
} from "../actions";

export const dynamic = "force-dynamic";

type Item = { id: string; title: string; platform: Platform; format: Format; stage: Stage; planned_date: string | null; data: Record<string, unknown>;
  qc_passed: boolean; qc_issues: { code: string; message: string }[]; reject_note: string | null; metrics: Record<string, unknown> | null;
  is_test: boolean; product_id: string | null; created_at: string };

const input = "mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm";
const ghost = "inline-flex items-center justify-center rounded-lg border border-stone-300 bg-white px-4 py-2 text-sm font-medium hover:bg-stone-50";

export default async function ContentItem({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ xabar?: string }> }) {
  const { company, member } = await requirePerm("team.manage");
  const { id } = await params;
  const sp = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const supabase = await createClient();
  const { data } = await supabase.from("content_items")
    .select("id, title, platform, format, stage, planned_date, data, qc_passed, qc_issues, reject_note, metrics, is_test, product_id, created_at")
    .eq("id", id).eq("company_id", company.id).maybeSingle();
  if (!data) notFound();
  const k = data as Item;
  const { data: product } = k.product_id
    ? await supabase.from("products").select("name, base_price, warranty_months").eq("id", k.product_id).maybeSingle()
    : { data: null };
  const isOwner = member.role === "owner";
  const f = STAGE_FIELD[k.stage];
  const locked = ["APPROVAL", "READY", "ANALYTICS"].includes(k.stage);
  const live = platformIssues(k.platform, k.format, k.data);
  const to = nextStage(k.stage);
  const rules = PLATFORM_RULES[k.platform];

  return (
    <div className="mx-auto max-w-4xl">
      <AgencyHeader active="/agentlik/kontent" title={k.title} sub={`${rules.label} · ${k.format} · ${k.planned_date ?? "sana yo'q"}${k.is_test ? " · 🧪 TEST" : ""}`} />
      <Flash msg={sp.xabar} />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <Link href={`/agentlik/kontent${k.is_test ? "?test=1" : ""}`} className="text-sm text-emerald-800 hover:underline">← Kontent fabrikasi</Link>
        <StageBadge s={k.stage} />
      </div>

      {/* Konveyer */}
      <ol className="mb-5 flex gap-1 overflow-x-auto pb-1 text-[11px]" aria-label="Bosqichlar">
        {STAGES.map((s, i) => {
          const cur = STAGES.indexOf(k.stage);
          return <li key={s} className={`whitespace-nowrap rounded px-2 py-1 ${i < cur ? "bg-emerald-100 text-emerald-900" : i === cur ? "bg-emerald-800 font-semibold text-white" : "bg-stone-100 text-stone-500"}`}>{i + 1}. {STAGE_LABEL[s]}</li>;
        })}
      </ol>

      {k.reject_note && <div className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-2 text-sm text-rose-900">Boss rad etgan: {k.reject_note}</div>}

      {f && !locked && (
        <section className={card + " mb-5"}>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold text-emerald-900">{STAGE_LABEL[k.stage]} <span className="text-xs font-normal text-stone-500">· mas&apos;ul: {f.agent}</span></h2>
            {k.data[`${f.key}_source`] === "template" && <span className="rounded bg-yellow-100 px-2 py-0.5 text-xs font-semibold text-yellow-900">Shablon (AI emas)</span>}
          </div>
          <p className="mb-2 text-xs text-stone-500">{f.hint}</p>
          <form action={saveStageAction} className="space-y-3">
            <input type="hidden" name="id" value={k.id} />
            {k.stage === "CALENDAR" ? (
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="text-sm">Sana<input type="date" name="planned_date" defaultValue={k.planned_date ?? ""} className={input} /></label>
                <label className="text-sm">Vaqt / izoh<input name="value" defaultValue={String(k.data[f.key] ?? "")} placeholder={`Tavsiya: ${rules.bestTime}`} className={input} /></label>
              </div>
            ) : (
              <textarea name="value" rows={k.stage === "COPY" || k.stage === "SCRIPT" ? 9 : 5} defaultValue={String(k.data[f.key] ?? "")} className={input} aria-label={STAGE_LABEL[k.stage]} />
            )}
            {(k.stage === "DESIGN" || k.stage === "PRODUCT") && (
              <label className="block text-sm">Format
                <select name="format" defaultValue={k.format} className={input}>{FORMATS.map((x) => <option key={x} value={x} disabled={!rules.formats.includes(x)}>{x}{rules.formats.includes(x) ? "" : " (mos emas)"}</option>)}</select>
              </label>
            )}
            <div className="flex flex-wrap gap-2"><button className={ghost}>Saqlash</button></div>
          </form>
          <div className="mt-3 flex flex-wrap gap-2">
            {!String(k.data[f.key] ?? "").trim() && k.stage !== "CALENDAR" && (
              <form action={fillTemplateAction}><input type="hidden" name="id" value={k.id} /><button className={ghost}>Shablon qo&apos;yish (katalogdan)</button></form>
            )}
            {to && <form action={advanceAction}><input type="hidden" name="id" value={k.id} /><button className={btnGreen}>Keyingi: {STAGE_LABEL[to]} →</button></form>}
          </div>
          {k.stage === "COPY" && <p className="mt-2 text-xs text-stone-500">{rules.label}: matn ≤ {rules.maxText} belgi, heshteg ≤ {rules.maxHashtags}. {rules.spec}.</p>}
        </section>
      )}

      {k.stage === "QC" && (
        <section className={card + " mb-5"}>
          <h2 className="mb-2 font-semibold text-emerald-900">CEO sifat nazorati</h2>
          <p className="mb-3 text-sm text-stone-600">Tekshiriladi: barcha bosqichlar to&apos;ldirilgani, platforma limitlari, narx faqat katalogdan{product?.base_price ? "" : " (bu mahsulotda katalog narxi yo'q — matnda narx bo'lmasin)"}, chegirma faqat Boss tasdiqlagan, &quot;kafolat/eng arzon&quot; kabi da&apos;volar manbali.</p>
          {k.qc_issues?.length > 0 && <ul className="mb-3 list-disc space-y-1 pl-5 text-sm text-rose-800">{k.qc_issues.map((i, n) => <li key={n}>{i.message}</li>)}</ul>}
          <div className="flex flex-wrap gap-2">
            <form action={advanceAction}><input type="hidden" name="id" value={k.id} /><button className={btnGreen}>QC ni o&apos;tkazish → Boss tasdig&apos;i</button></form>
          </div>
          <p className="mt-2 text-xs text-stone-500">Xato bo&apos;lsa: matnni tuzatish uchun Boss rad etadi yoki quyidagi maydonlar orqali qayta ishlang (QC bosqichida matn o&apos;zgarsa QC qaytadan o&apos;tkaziladi).</p>
        </section>
      )}

      {k.stage === "APPROVAL" && (
        <section className={card + " mb-5 border-orange-300"}>
          <h2 className="mb-2 font-semibold text-orange-900">Boss tasdig&apos;i</h2>
          {isOwner ? (
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
              <form action={approveContentAction}><input type="hidden" name="id" value={k.id} /><button className={btnGreen}>Tasdiqlash (nashrga tayyor)</button></form>
              <form action={rejectContentAction} className="flex flex-1 gap-2">
                <input type="hidden" name="id" value={k.id} />
                <input name="note" required minLength={3} placeholder="Rad etish sababi" aria-label="Rad etish sababi" className={input + " !mt-0"} />
                <button className={ghost}>Rad etish</button>
              </form>
            </div>
          ) : <p className="text-sm text-stone-600">Faqat kompaniya egasi (Boss) tasdiqlaydi.</p>}
        </section>
      )}

      {k.stage === "READY" && (
        <section className={card + " mb-5 border-emerald-300"}>
          <h2 className="mb-2 font-semibold text-emerald-900">Nashrga tayyor</h2>
          <p className="mb-3 text-sm text-stone-600">Matnni nusxalab {rules.label}&apos;da qo&apos;lda joylang. Avtomatik nashr ulanmagan va Boss&apos;ning alohida tasdig&apos;isiz yoqilmaydi.</p>
          <div className="flex flex-wrap gap-2">
            <button disabled className={ghost + " opacity-50"} title="Tashqi platforma ulanmagan">Nashr qilish (o&apos;chirilgan)</button>
            <form action={advanceAction}><input type="hidden" name="id" value={k.id} /><button className={btnGreen}>Joylandi → Analitika</button></form>
          </div>
        </section>
      )}

      {k.stage === "ANALYTICS" && (
        <section className={card + " mb-5"}>
          <h2 className="mb-2 font-semibold text-emerald-900">Analitika (faqat haqiqiy raqamlar)</h2>
          {k.metrics ? <pre className="mb-3 overflow-x-auto rounded bg-stone-50 p-3 text-xs">{JSON.stringify(k.metrics, null, 2)}</pre> : <p className="mb-3 text-sm text-stone-500">Ma&apos;lumot yo&apos;q — raqamlar platforma statistikasidan qo&apos;lda kiritiladi.</p>}
          <form action={metricsAction} className="grid gap-3 sm:grid-cols-3">
            <input type="hidden" name="id" value={k.id} />
            <label className="text-sm sm:col-span-3">Manba (majburiy)<input name="source" required minLength={3} placeholder={`${rules.label} statistikasi`} className={input} /></label>
            {[["reach", "Qamrov"], ["views", "Ko'rishlar"], ["likes", "Layklar"], ["comments", "Izohlar"], ["leads", "Lidlar (CRM)"]].map(([n, l]) => (
              <label key={n} className="text-sm">{l}<input name={n} type="number" min={0} step={1} inputMode="numeric" className={input} /></label>
            ))}
            <div className="flex items-end"><button className={btnGreen}>Saqlash</button></div>
          </form>
        </section>
      )}

      {isOwner && !["APPROVAL", "READY", "ANALYTICS"].includes(k.stage) && (
        <section className={card + " mb-5"}>
          <h2 className="mb-2 text-sm font-semibold text-stone-700">Boss tasdiqlagan fakt (QC manbasi)</h2>
          <form action={bossFactAction} className="flex flex-wrap items-end gap-2">
            <input type="hidden" name="id" value={k.id} />
            <label className="text-sm">Chegirma, %<input name="discount" type="number" min={0} max={90} step={1} defaultValue={Number(k.data.boss_discount ?? 0)} className={input} /></label>
            <button className={ghost}>Saqlash</button>
          </form>
        </section>
      )}

      <section className={card + " mb-5"}>
        <h2 className="mb-2 font-semibold text-emerald-900">Kontent kartasi</h2>
        <dl className="grid gap-3 text-sm">
          {STAGES.filter((s) => STAGE_FIELD[s]).map((s) => {
            const key = STAGE_FIELD[s]!.key;
            const v = String(k.data[key] ?? "").trim();
            return <div key={s}><dt className="text-xs font-semibold text-stone-500">{STAGE_LABEL[s]}</dt><dd className="whitespace-pre-wrap text-stone-800">{v || <span className="text-stone-400">—</span>}</dd></div>;
          })}
        </dl>
        {live.length > 0 && <ul className="mt-3 list-disc pl-5 text-xs text-amber-800">{live.map((i, n) => <li key={n}>{i.message}</li>)}</ul>}
        <div className="mt-3 text-xs text-stone-500">Mahsulot: {product?.name ?? "—"} · yaratilgan {fmtDate(k.created_at)}</div>
      </section>
    </div>
  );
}
