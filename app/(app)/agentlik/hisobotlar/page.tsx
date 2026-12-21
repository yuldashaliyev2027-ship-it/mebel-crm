import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { requirePerm } from "@/lib/session";
import { AgencyHeader, card, fmtDate } from "../_ui";

export const dynamic = "force-dynamic";
const KIND: Record<string, string> = { morning: "Ertalabki (09:00)", daily: "Kunlik (18:00)", weekly: "Haftalik", monthly: "Oylik", analyst: "Analitik" };

/** Hisobot matni Telegram HTML (<b>, <i>) — oddiy matnga aylantiramiz, XSS xavfi bo'lmasin */
function plain(html: string) {
  return html.replace(/<br\s*\/?>/g, "\n").replace(/<[^>]+>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
}

export default async function Reports({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
  const { company } = await requirePerm("team.manage");
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: list } = await supabase.from("ai_reports").select("id, kind, title, period_start, period_end, is_test, created_at").eq("company_id", company.id).order("created_at", { ascending: false }).limit(60);
  const id = sp.id ?? list?.[0]?.id;
  const { data: cur } = id ? await supabase.from("ai_reports").select("*").eq("company_id", company.id).eq("id", id).maybeSingle() : { data: null };

  return (
    <div className="mx-auto max-w-6xl">
      <AgencyHeader active="/agentlik/hisobotlar" title="Hisobotlar" sub="Avtomatik: 09:00 ertalabki · 18:00 kunlik · yakshanba 18:00 haftalik · oyning 1–3 kunlari oylik (Toshkent vaqti)" />
      <div className="grid gap-5 lg:grid-cols-[300px_1fr]">
        <div className={card + " !p-2"}>
          {(list ?? []).length === 0 && <p className="p-3 text-sm text-stone-500">Hali hisobot yo&apos;q. Birinchisi keyingi cron ishga tushganda paydo bo&apos;ladi.</p>}
          <ul className="text-sm">
            {(list ?? []).map((r) => (
              <li key={r.id}>
                <Link href={`/agentlik/hisobotlar?id=${r.id}`} className={`block rounded-lg px-3 py-2 ${r.id === id ? "bg-emerald-50 font-semibold text-emerald-900" : "hover:bg-stone-50"}`}>
                  {KIND[r.kind] ?? r.kind}{r.is_test ? " · TEST" : ""}
                  <div className="text-xs font-normal text-stone-500">{r.period_start}{r.period_end !== r.period_start ? ` — ${r.period_end}` : ""} · {fmtDate(r.created_at)}</div>
                </Link>
              </li>
            ))}
          </ul>
        </div>
        <div className={card}>
          {cur ? (
            <>
              <h2 className="mb-3 text-lg font-semibold text-emerald-900">{cur.title}</h2>
              <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed">{plain(cur.body)}</pre>
            </>
          ) : <p className="text-sm text-stone-500">Hisobot tanlang.</p>}
        </div>
      </div>
    </div>
  );
}
