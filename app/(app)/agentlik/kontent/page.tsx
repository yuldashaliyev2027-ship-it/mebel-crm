import Link from "next/link";
import { randomUUID } from "node:crypto";
import { createClient } from "@/lib/supabase/server";
import { requirePerm } from "@/lib/session";
import { STAGES, STAGE_LABEL, PLATFORMS, PLATFORM_RULES, type Stage } from "@/lib/agency/content";
import { AgencyHeader, Flash, StageBadge, btnGreen, card } from "../_ui";
import { createPlanAction } from "./actions";

export const dynamic = "force-dynamic";

type Row = { id: string; title: string; platform: string; format: string; stage: Stage; planned_date: string | null; is_test: boolean; qc_passed: boolean };

const tashkentToday = () => new Date(Date.now() + 5 * 3_600_000).toISOString().slice(0, 10);

export default async function ContentFactory({ searchParams }: { searchParams: Promise<{ test?: string; stage?: string; platform?: string; xabar?: string; oy?: string }> }) {
  const { company } = await requirePerm("team.manage");
  const sp = await searchParams;
  const showTest = sp.test === "1";
  const stage = (STAGES as readonly string[]).includes(sp.stage ?? "") ? (sp.stage as Stage) : null;
  const platform = (PLATFORMS as readonly string[]).includes(sp.platform ?? "") ? sp.platform! : null;
  const month = /^\d{4}-\d{2}$/.test(sp.oy ?? "") ? sp.oy! : tashkentToday().slice(0, 7);
  const supabase = await createClient();

  let q = supabase.from("content_items").select("id, title, platform, format, stage, planned_date, is_test, qc_passed")
    .eq("company_id", company.id).eq("is_test", showTest).order("planned_date", { ascending: true, nullsFirst: false }).limit(300);
  if (stage) q = q.eq("stage", stage);
  if (platform) q = q.eq("platform", platform);
  const [{ data, error }, { data: products }] = await Promise.all([
    q,
    supabase.from("products").select("id, name, base_price").eq("company_id", company.id).eq("is_active", true).order("name").limit(500),
  ]);
  const rows = (data ?? []) as Row[];
  const counts = Object.fromEntries(STAGES.map((s) => [s, rows.filter((r) => r.stage === s).length]));

  // Kalendar: tanlangan oy
  const [y, m] = month.split("-").map(Number);
  const daysIn = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const firstDow = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7; // Dushanba = 0
  const byDate = new Map<string, Row[]>();
  for (const r of rows) if (r.planned_date?.startsWith(month)) byDate.set(r.planned_date, [...(byDate.get(r.planned_date) ?? []), r]);
  const shift = (k: number) => { const d = new Date(Date.UTC(y, m - 1 + k, 1)); return d.toISOString().slice(0, 7); };
  const qs = (over: Record<string, string | null>) => {
    const p = new URLSearchParams();
    const base: Record<string, string | null> = { test: showTest ? "1" : null, stage, platform, oy: month, ...over };
    for (const [k, v] of Object.entries(base)) if (v) p.set(k, v);
    const s = p.toString();
    return s ? `?${s}` : "";
  };

  return (
    <div className="mx-auto max-w-6xl">
      <AgencyHeader active="/agentlik/kontent" title="Kontent fabrikasi" sub="Mahsulot → auditoriya → g'oya → strategiya → matn → ssenariy → dizayn → kalendar → CEO QC → Boss tasdig'i → nashrga tayyor → analitika" />
      <Flash msg={sp.xabar} />
      {error && <div className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-2 text-sm text-rose-900">Kontent jadvali topilmadi yoki ruxsat yo&apos;q: {error.message} (0045 migratsiyasi qo&apos;llanmagan bo&apos;lishi mumkin)</div>}

      <div className="mb-4 flex flex-wrap gap-2 text-sm">
        <Link href={`/agentlik/kontent${qs({ test: null })}`} className={`rounded-lg px-3 py-1.5 ${!showTest ? "bg-emerald-800 text-white" : "bg-stone-100"}`}>Real</Link>
        <Link href={`/agentlik/kontent${qs({ test: "1" })}`} className={`rounded-lg px-3 py-1.5 ${showTest ? "bg-yellow-300 text-yellow-950" : "bg-stone-100"}`}>🧪 Test</Link>
        <span className="mx-1 self-center text-stone-300">|</span>
        <Link href={`/agentlik/kontent${qs({ platform: null })}`} className={`rounded-lg px-3 py-1.5 ${!platform ? "bg-stone-800 text-white" : "bg-stone-100"}`}>Barcha platformalar</Link>
        {PLATFORMS.map((p) => (
          <Link key={p} href={`/agentlik/kontent${qs({ platform: p })}`} className={`rounded-lg px-3 py-1.5 ${platform === p ? "bg-stone-800 text-white" : "bg-stone-100"}`}>{PLATFORM_RULES[p].label}</Link>
        ))}
      </div>

      <section className={card + " mb-5"}>
        <h2 className="mb-3 font-semibold text-emerald-900">Kontent-reja yaratish</h2>
        <form action={createPlanAction} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <input type="hidden" name="request_id" value={randomUUID()} />
          <label className="text-sm">Mahsulot (katalog)
            <select name="product_id" className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2">
              <option value="">— Brend kontenti (mahsulotsiz) —</option>
              {(products ?? []).map((p) => <option key={p.id} value={p.id}>{p.name}{p.base_price ? "" : " (narx yo'q)"}</option>)}
            </select>
          </label>
          <label className="text-sm">Davr
            <select name="days" defaultValue="7" className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2">
              <option value="1">1 kun</option><option value="7">7 kun</option><option value="14">14 kun</option><option value="30">30 kun</option>
            </select>
          </label>
          <label className="text-sm">Boshlanish
            <input type="date" name="start" defaultValue={tashkentToday()} required className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2" />
          </label>
          <fieldset className="text-sm">
            <legend>Platformalar</legend>
            <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1">
              {PLATFORMS.map((p) => (
                <label key={p} className="inline-flex items-center gap-1"><input type="checkbox" name="platform" value={p} defaultChecked={p === "instagram" || p === "telegram"} /> {PLATFORM_RULES[p].label}</label>
              ))}
            </div>
          </fieldset>
          <label className="inline-flex items-center gap-2 text-sm"><input type="checkbox" name="is_test" defaultChecked={showTest} /> 🧪 TEST reja</label>
          <div className="sm:col-span-2 lg:col-span-3 flex items-center justify-end"><button className={btnGreen}>Reja yaratish</button></div>
        </form>
        <p className="mt-2 text-xs text-stone-500">Har kun uchun bitta kontent yaratiladi. Narx faqat katalogdan, chegirma faqat Boss tasdiqlagan bo&apos;lsa. Tashqi platformaga avtomatik nashr YO&apos;Q.</p>
      </section>

      <div className="mb-5 flex gap-2 overflow-x-auto pb-1 text-xs">
        <Link href={`/agentlik/kontent${qs({ stage: null })}`} className={`whitespace-nowrap rounded-lg px-2.5 py-1.5 ${!stage ? "bg-emerald-800 text-white" : "bg-stone-100"}`}>Hammasi ({rows.length})</Link>
        {STAGES.map((s) => (
          <Link key={s} href={`/agentlik/kontent${qs({ stage: s })}`} className={`whitespace-nowrap rounded-lg px-2.5 py-1.5 ${stage === s ? "bg-emerald-800 text-white" : "bg-stone-100"}`}>{STAGE_LABEL[s]} {stage ? "" : `(${counts[s]})`}</Link>
        ))}
      </div>

      <section className={card + " mb-5"} data-testid="content-calendar">
        <div className="mb-3 flex items-center justify-between">
          <Link href={`/agentlik/kontent${qs({ oy: shift(-1) })}`} className="rounded-lg bg-stone-100 px-3 py-1 text-sm" aria-label="Oldingi oy">←</Link>
          <h2 className="font-semibold text-emerald-900">Kontent kalendari · {month}</h2>
          <Link href={`/agentlik/kontent${qs({ oy: shift(1) })}`} className="rounded-lg bg-stone-100 px-3 py-1 text-sm" aria-label="Keyingi oy">→</Link>
        </div>
        <div className="grid grid-cols-7 gap-1 text-center text-[11px] text-stone-500">{["Du", "Se", "Ch", "Pa", "Ju", "Sh", "Ya"].map((d) => <div key={d}>{d}</div>)}</div>
        <div className="mt-1 grid grid-cols-7 gap-1">
          {Array.from({ length: firstDow }, (_, i) => <div key={"e" + i} />)}
          {Array.from({ length: daysIn }, (_, i) => {
            const d = `${month}-${String(i + 1).padStart(2, "0")}`;
            const items = byDate.get(d) ?? [];
            return (
              <div key={d} className={`min-h-14 rounded-md border p-1 text-left text-[11px] ${items.length ? "border-emerald-300 bg-emerald-50" : "border-stone-100"}`}>
                <div className="font-semibold text-stone-600">{i + 1}</div>
                {items.slice(0, 3).map((r) => <Link key={r.id} href={`/agentlik/kontent/${r.id}`} title={r.title} className="block truncate text-emerald-900 hover:underline">{PLATFORM_RULES[r.platform as keyof typeof PLATFORM_RULES]?.label.slice(0, 2)} · {STAGE_LABEL[r.stage].split(" ")[0]}</Link>)}
                {items.length > 3 && <div className="text-stone-500">+{items.length - 3}</div>}
              </div>
            );
          })}
        </div>
      </section>

      {rows.length === 0 ? (
        <div className={card + " text-sm text-stone-500"}>Kontent yo&apos;q. Yuqorida reja yarating.</div>
      ) : (
        <div className="space-y-2">
          {rows.map((r) => (
            <Link key={r.id} href={`/agentlik/kontent/${r.id}`} className={card + " flex flex-wrap items-center justify-between gap-2 !p-4 hover:border-emerald-300"}>
              <div className="min-w-0 flex-1">
                <div className="truncate font-medium text-stone-900">{r.title}</div>
                <div className="text-xs text-stone-500">{PLATFORM_RULES[r.platform as keyof typeof PLATFORM_RULES]?.label} · {r.format} · {r.planned_date ?? "sana yo'q"}{r.is_test ? " · TEST" : ""}</div>
              </div>
              <StageBadge s={r.stage} />
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
