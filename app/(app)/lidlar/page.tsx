import Link from "next/link";
import { one } from "@/lib/one";
import { createClient } from "@/lib/supabase/server";
import { requireAnyPerm } from "@/lib/session";
import { can } from "@/lib/permissions";
import { OPEN_STAGES, SOURCES, type LeadSource, type LeadStage } from "@/lib/leads";
import { LeadBoard, type BoardLead } from "./LeadBoard";
import { companyLists } from "@/lib/settings";

type Search = { kim?: string; manba?: string; q?: string };

export default async function LeadsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const { member, company } = await requireAnyPerm("leads.edit", "leads.view_all");
  const sp = await searchParams;
  const seeAll = can(member, "leads.view_all");
  const supabase = await createClient();

  // Yopilgan (yutilgan/yo'qotilgan) lidlarning faqat oxirgi 30 kunlisi — doska yengil bo'lsin
  const since = new Date(Date.now() - 30 * 86_400_000).toISOString();

  let query = supabase
    .from("leads")
    .select(
      "id, full_name, phone, source, stage, interest, budget, next_contact_at, assigned_to, lost_reason, updated_at, is_test, assignee:members!assigned_to(full_name)",
    )
    .or(`stage.in.(${OPEN_STAGES.join(",")}),updated_at.gte.${since}`)
    .is("merged_into", null)
    .order("next_contact_at", { ascending: true, nullsFirst: false })
    .order("created_at", { ascending: false })
    .limit(500);

  const kim = sp.kim ?? (seeAll ? "hammasi" : "men");
  if (kim === "men") query = query.eq("assigned_to", member.id);
  else if (seeAll && kim !== "hammasi") query = query.eq("assigned_to", kim);

  if (sp.manba && SOURCES.some((s) => s.key === sp.manba)) query = query.eq("source", sp.manba);

  const q = sp.q?.trim().replace(/[,()%]/g, " ");
  if (q) {
    const digits = q.replace(/\D/g, "");
    query = digits.length >= 4
      ? query.ilike("phone", `%${digits.slice(-9)}%`)
      : query.or(`full_name.ilike.%${q}%,interest.ilike.%${q}%`);
  }

  const [{ data: rows, error }, { data: staff }] = await Promise.all([
    query,
    seeAll
      ? supabase.from("members").select("id, full_name").eq("is_active", true).order("full_name")
      : Promise.resolve({ data: [] as { id: string; full_name: string }[] }),
  ]);

  const leads: BoardLead[] = (rows ?? []).map((r) => ({
    id: r.id,
    is_test: r.is_test,
    full_name: r.full_name,
    phone: r.phone,
    source: r.source as LeadSource,
    stage: r.stage as LeadStage,
    interest: r.interest,
    budget: r.budget,
    next_contact_at: r.next_contact_at,
    lost_reason: r.lost_reason,
    assignee: one<{ full_name: string }>(r.assignee)?.full_name ?? null,
  }));

  const chip = (href: string, label: string, active: boolean) => (
    <Link
      href={href}
      className={`rounded-full px-3 py-1 text-sm ${
        active ? "bg-ink text-white" : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
      }`}
    >
      {label}
    </Link>
  );
  const withParam = (k: keyof Search, v: string | undefined) => {
    const p = new URLSearchParams(Object.entries(sp).filter(([, x]) => x) as [string, string][]);
    if (v) p.set(k, v);
    else p.delete(k);
    const s = p.toString();
    return `/lidlar${s ? `?${s}` : ""}`;
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Lidlar</h1>
        {can(member, "leads.edit") && (
          <Link href="/lidlar/yangi" className="btn">+ Yangi lid</Link>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {chip(withParam("kim", "men"), "Menga biriktirilgan", kim === "men")}
        {seeAll && chip(withParam("kim", "hammasi"), "Hammasi", kim === "hammasi")}
        {seeAll && (staff?.length ?? 0) > 1 && (
          <form action="/lidlar" className="contents">
            {sp.manba && <input type="hidden" name="manba" value={sp.manba} />}
            {sp.q && <input type="hidden" name="q" value={sp.q} />}
            <select
              name="kim"
              defaultValue={kim !== "men" && kim !== "hammasi" ? kim : ""}
              className="input w-auto py-1"
              aria-label="Xodim bo'yicha"
            >
              <option value="">Xodim bo&apos;yicha...</option>
              {staff?.map((s) => (
                <option key={s.id} value={s.id}>{s.full_name}</option>
              ))}
            </select>
            <button className="btn-ghost py-1">Ko&apos;rsatish</button>
          </form>
        )}
        <span className="mx-1 h-5 w-px bg-slate-300" />
        {chip(withParam("manba", undefined), "Barcha manbalar", !sp.manba)}
        {SOURCES.map((s) => chip(withParam("manba", s.key), s.label, sp.manba === s.key))}
        <form action="/lidlar" className="ml-auto">
          {sp.kim && <input type="hidden" name="kim" value={sp.kim} />}
          {sp.manba && <input type="hidden" name="manba" value={sp.manba} />}
          <input name="q" defaultValue={sp.q} placeholder="Ism, telefon, qiziqish..." className="input w-56 py-1" />
        </form>
      </div>

      {error ? (
        <p className="text-sm text-red-600">{error.message}</p>
      ) : (
        <LeadBoard leads={leads} canEdit={can(member, "leads.edit")} canOrder={can(member, "orders.edit")} reasons={(await companyLists(supabase, company.id)).lostReasons} />
      )}
    </div>
  );
}
