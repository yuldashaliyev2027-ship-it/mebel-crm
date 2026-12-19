import Link from "next/link";
import { one } from "@/lib/one";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireAnyPerm } from "@/lib/session";
import { can } from "@/lib/permissions";
import {
  formatPhone,
  formatSum,
  SOURCE_LABEL,
  STAGE_LABEL,
  type LeadSource,
  type LeadStage,
} from "@/lib/leads";
import { updateLead } from "../actions";
import { LeadForm } from "../LeadForm";
import { assignableStaff, toTashkentLocal } from "../staff";
import { StageActions } from "./StageActions";
import { NoteForm } from "./NoteForm";
import { companyLists } from "@/lib/settings";

const EVENT_ICON: Record<string, string> = {
  created: "＋",
  note: "✎",
  call: "☎",
  stage: "→",
  assign: "👤",
};

export default async function LeadPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { member, company } = await requireAnyPerm("leads.edit", "leads.view_all");
  const supabase = await createClient();

  const [{ data: lead }, { data: events }] = await Promise.all([
    supabase
      .from("leads")
      .select(
        "id, full_name, phone, source, stage, interest, budget, next_contact_at, assigned_to, customer_id, lost_reason, created_at, assignee:members!assigned_to(full_name)",
      )
      .eq("id", id)
      .maybeSingle(),
    supabase
      .from("lead_events")
      .select("id, kind, body, from_stage, to_stage, created_at, author:members!author_id(full_name)")
      .eq("lead_id", id)
      .order("created_at", { ascending: false })
      .limit(100),
  ]);

  // RLS: ruxsat bo'lmasa lid "topilmaydi"
  if (!lead) notFound();

  const { data: linkedOrdersData } = await supabase
    .from("orders")
    .select("id, number")
    .eq("lead_id", lead.id)
    .order("created_at", { ascending: false });
  const linkedOrders = (linkedOrdersData ?? []) as { id: string; number: string }[];

  const canEdit = can(member, "leads.edit");
  const staff = canEdit ? await assignableStaff(member) : [];
  const stage = lead.stage as LeadStage;
  const assignee = one<{ full_name: string }>(lead.assignee);

  return (
    <div className="space-y-4">

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">{lead.full_name}</h1>
          <p className="text-sm text-slate-600">
            {SOURCE_LABEL[lead.source as LeadSource]} · {STAGE_LABEL[stage]}
            {assignee && <> · Mas&apos;ul: {assignee.full_name}</>}
            {lead.budget ? <> · {formatSum(lead.budget)}</> : null}
          </p>
        </div>
        {lead.phone && (
          <div className="flex gap-2">
            <a href={`tel:${lead.phone}`} className="btn">☎ {formatPhone(lead.phone)}</a>
            <a
              href={`https://t.me/+${lead.phone.replace(/\D/g, "")}`}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-ghost"
            >
              Telegram
            </a>
          </div>
        )}
      </div>

      {canEdit && (
        <StageActions
          leadId={lead.id}
          name={lead.full_name}
          stage={stage}
          reasons={(await companyLists(supabase, company.id)).lostReasons}
          canOrder={can(member, "orders.edit")}
          hasPhone={!!lead.phone}
        />
      )}

      {stage === "offer" && can(member, "orders.edit") && lead.phone && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-brand-100 bg-brand-50 p-3 text-sm">
          <span>Mijoz rozi bo&apos;ldimi? Buyurtma saqlansa, lid avtomatik &quot;Tasdiqlandi&quot;ga o&apos;tadi va Buyurtmalar bo&apos;limiga tushadi.</span>
          <Link href={`/buyurtmalar/yangi?lid=${lead.id}`} className="btn py-1">Buyurtma ochish</Link>
        </div>
      )}

      {stage === "won" && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
          <span>
            {linkedOrders.length
              ? `Tasdiqlandi — buyurtma ${linkedOrders.map((o) => o.number).join(", ")} ochilgan.`
              : "Tasdiqlandi, mijoz kartasi yaratildi. Buyurtma hali ochilmagan."}
          </span>
          {linkedOrders.length > 0 && (
            <Link href={`/buyurtmalar/${linkedOrders[0].id}`} className="btn bg-emerald-600 py-1 hover:bg-emerald-700">
              Buyurtmani ochish
            </Link>
          )}
          {!linkedOrders.length && can(member, "orders.edit") && lead.phone && (
            <Link href={`/buyurtmalar/yangi?lid=${lead.id}`} className="btn bg-emerald-600 py-1 hover:bg-emerald-700">
              Buyurtma ochish
            </Link>
          )}
        </div>
      )}
      {stage === "lost" && lead.lost_reason && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-900">
          Yo&apos;qotilgan. Sabab: {lead.lost_reason}
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-5">
        <div className="space-y-4 lg:col-span-3">
          {canEdit ? (
            <LeadForm
              action={updateLead.bind(null, lead.id)}
              staff={staff}
              currentLeadId={lead.id}
              cancelHref="/lidlar"
              initial={{
                full_name: lead.full_name,
                phone: lead.phone,
                source: lead.source as LeadSource,
                interest: lead.interest,
                budget: lead.budget,
                next_contact_local: toTashkentLocal(lead.next_contact_at),
                assigned_to: lead.assigned_to,
              }}
            />
          ) : (
            <div className="card space-y-2 text-sm">
              <p><b>Nima so&apos;radi:</b> {lead.interest ?? "—"}</p>
            </div>
          )}
        </div>

        <aside className="space-y-4 lg:col-span-2">
          {canEdit && <NoteForm leadId={lead.id} />}

          <section className="card">
            <h2 className="mb-3 font-semibold">Tarix</h2>
            <ol className="space-y-3">
              {events?.map((e) => {
                const author = one<{ full_name: string }>(e.author);
                return (
                  <li key={e.id} className="flex gap-3 text-sm">
                    <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-slate-100 text-xs">
                      {EVENT_ICON[e.kind] ?? "•"}
                    </span>
                    <div className="min-w-0">
                      <p>
                        {e.kind === "created" && "Lid yaratildi"}
                        {e.kind === "stage" && (
                          <>
                            {STAGE_LABEL[e.from_stage as LeadStage]} → <b>{STAGE_LABEL[e.to_stage as LeadStage]}</b>
                          </>
                        )}
                        {e.kind === "assign" && <>Mas&apos;ul: <b>{e.body}</b></>}
                        {(e.kind === "note" || e.kind === "call") && (
                          <span className="whitespace-pre-wrap">{e.body}</span>
                        )}
                        {e.kind === "stage" && e.body && <span className="text-rose-700"> ({e.body})</span>}
                      </p>
                      <p className="text-xs text-slate-500">
                        {author?.full_name ?? "Tizim"} ·{" "}
                        {new Date(e.created_at).toLocaleString("uz-UZ", {
                          timeZone: "Asia/Tashkent",
                          day: "2-digit",
                          month: "2-digit",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ol>
          </section>
        </aside>
      </div>
    </div>
  );
}
