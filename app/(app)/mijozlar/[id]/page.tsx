import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { one } from "@/lib/one";
import { createClient } from "@/lib/supabase/server";
import { requireAnyPerm } from "@/lib/session";
import { can } from "@/lib/permissions";
import { formatPhone, formatSum, SOURCE_LABEL, STAGE_LABEL, type LeadSource, type LeadStage } from "@/lib/leads";
import { ORDER_STATUS, type OrderStatus } from "@/lib/orders";
import { DELIVERY_STATUS, KIND_LABEL, METHOD_LABEL, type DeliveryStatus, type PaymentKind, type PaymentMethod } from "@/lib/money";
import { formatDate, formatDateTime } from "@/lib/format";
import { CustomerEditForm, MergeCustomerForm } from "./Forms";

type TimelineItem = { at: string; icon: string; text: string; sub?: string; href?: string };

export default async function CustomerPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { member } = await requireAnyPerm("leads.edit", "orders.edit", "orders.view_all");
  const supabase = await createClient();
  const money = can(member, "money.view");
  const costs = can(member, "costs.view");

  const { data: customer } = await supabase
    .from("customers")
    .select("id, full_name, phone, address, notes, telegram_chat_id, is_test, merged_into, created_at")
    .eq("id", id)
    .maybeSingle();
  if (!customer) notFound();
  if (customer.merged_into) redirect(`/mijozlar/${customer.merged_into}`);

  const [{ data: leads }, { data: orders }] = await Promise.all([
    supabase
      .from("leads")
      .select("id, full_name, source, stage, interest, budget, created_at, merged_into, lost_reason, assignee:members!assigned_to(full_name)")
      .eq("customer_id", id)
      .order("created_at", { ascending: false }),
    supabase
      .from("orders")
      .select("id, number, status, sale_total, discount, deadline, created_at, delivered_at, is_test, manager:members!manager_id(full_name)")
      .eq("customer_id", id)
      .order("created_at", { ascending: false }),
  ]);

  const orderIds = (orders ?? []).map((o) => o.id);
  const leadIds = (leads ?? []).map((l) => l.id);
  const none = ["00000000-0000-0000-0000-000000000000"];

  const [{ data: fin }, { data: payments }, { data: deliveries }, { data: events }] = await Promise.all([
    supabase
      .from("order_finance")
      .select("order_id, revenue, paid_by_customer, customer_debt, profit, cost_missing")
      .in("order_id", orderIds.length ? orderIds : none),
    money
      ? supabase
          .from("payments")
          .select("id, order_id, direction, kind, amount, method, paid_at, voided_at")
          .in("order_id", orderIds.length ? orderIds : none)
          .eq("direction", "in")
          .order("paid_at", { ascending: false })
      : Promise.resolve({ data: [] as never[] }),
    supabase
      .from("deliveries")
      .select("id, order_id, scheduled_at, status, delivered_at")
      .in("order_id", orderIds.length ? orderIds : none),
    supabase
      .from("lead_events")
      .select("id, lead_id, kind, body, created_at, author:members!author_id(full_name)")
      .in("lead_id", leadIds.length ? leadIds : none)
      .in("kind", ["note", "call", "merge"])
      .order("created_at", { ascending: false })
      .limit(100),
  ]);

  const finBy = new Map((fin ?? []).map((f) => [f.order_id, f]));
  const numberBy = new Map((orders ?? []).map((o) => [o.id, o.number]));
  const realOrders = (orders ?? []).filter((o) => !o.is_test && !["draft", "cancelled"].includes(o.status));
  const sum = (k: "revenue" | "paid_by_customer" | "customer_debt" | "profit") =>
    realOrders.reduce((s, o) => s + Math.max(0, Number(finBy.get(o.id)?.[k] ?? 0)), 0);
  const profitUnknown = realOrders.some((o) => finBy.get(o.id)?.profit == null);
  const activeLeads = (leads ?? []).filter((l) => !l.merged_into);
  const openLeads = activeLeads.filter((l) => ["new", "contacted", "offer"].includes(l.stage));

  // Yagona tarix: lid, buyurtma, to'lov, yetkazish, izoh — vaqt bo'yicha
  const timeline: TimelineItem[] = [
    ...activeLeads.map((l) => ({
      at: l.created_at,
      icon: "＋",
      text: `Murojaat: ${SOURCE_LABEL[l.source as LeadSource]}${l.interest ? ` — ${l.interest}` : ""}`,
      sub: STAGE_LABEL[l.stage as LeadStage],
      href: `/lidlar/${l.id}`,
    })),
    ...(orders ?? []).map((o) => ({
      at: o.created_at,
      icon: "📦",
      text: `Buyurtma ${o.number} — ${formatSum(o.sale_total - o.discount)}`,
      sub: ORDER_STATUS[o.status as OrderStatus].label,
      href: `/buyurtmalar/${o.id}`,
    })),
    ...(payments ?? [])
      .filter((p) => !p.voided_at)
      .map((p) => ({
        at: p.paid_at,
        icon: "💵",
        text: `${KIND_LABEL[p.kind as PaymentKind]}: ${formatSum(p.amount)} (${METHOD_LABEL[p.method as PaymentMethod]})`,
        sub: numberBy.get(p.order_id) ?? undefined,
        href: `/buyurtmalar/${p.order_id}`,
      })),
    ...(deliveries ?? []).map((d) => ({
      at: d.delivered_at ?? d.scheduled_at,
      icon: "🚚",
      text: `Yetkazish ${numberBy.get(d.order_id) ?? ""}`,
      sub: DELIVERY_STATUS[d.status as DeliveryStatus].label,
      href: `/buyurtmalar/${d.order_id}`,
    })),
    ...(events ?? []).map((e) => ({
      at: e.created_at,
      icon: e.kind === "call" ? "☎" : e.kind === "merge" ? "⇄" : "✎",
      text: e.body ?? "",
      sub: one<{ full_name: string }>(e.author)?.full_name ?? "Tizim",
      href: `/lidlar/${e.lead_id}`,
    })),
  ].sort((a, b) => (a.at < b.at ? 1 : -1));

  const canEdit = can(member, "leads.edit") || can(member, "orders.edit");

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">
            {customer.full_name}
            {customer.is_test && <span className="ml-2 rounded bg-slate-200 px-2 align-middle text-sm">TEST</span>}
          </h1>
          <p className="text-sm text-slate-600">
            Mijoz {formatDate(customer.created_at)} dan beri
            {activeLeads.length > 0 && <> · Birinchi manba: {SOURCE_LABEL[activeLeads[activeLeads.length - 1].source as LeadSource]}</>}
            {customer.telegram_chat_id ? " · Telegram ulangan" : ""}
          </p>
          {customer.address && <p className="text-sm text-slate-600">{customer.address}</p>}
        </div>
        <div className="flex gap-2">
          <a href={`tel:${customer.phone}`} className="btn">☎ {formatPhone(customer.phone)}</a>
          <a href={`https://t.me/+${customer.phone.replace(/\D/g, "")}`} target="_blank" rel="noopener noreferrer" className="btn-ghost">
            Telegram
          </a>
          {can(member, "orders.edit") && (
            <Link href={`/buyurtmalar/yangi?mijoz=${customer.id}`} className="btn-ghost">+ Buyurtma</Link>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi label="Buyurtmalar" value={String(realOrders.length)} />
        <Kpi label="Jami savdo" value={formatSum(sum("revenue"))} />
        {money && <Kpi label="To'lagan" value={formatSum(sum("paid_by_customer"))} />}
        {money && <Kpi label="Qarz" value={formatSum(sum("customer_debt"))} tone={sum("customer_debt") > 0 ? "bad" : undefined} />}
        {costs && (
          <Kpi label="Foyda" value={profitUnknown ? "Tannarx to'liq emas" : formatSum(sum("profit"))} tone={profitUnknown ? "warn" : undefined} />
        )}
        <Kpi label="Ochiq lidlar" value={String(openLeads.length)} tone={openLeads.length > 1 ? "warn" : undefined} />
      </div>

      {openLeads.length > 1 && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          Bu mijozda {openLeads.length} ta ochiq lid bor. Ikki sotuvchi bir odamga qo&apos;ng&apos;iroq qilmasligi uchun
          lid kartasidan ularni bittaga birlashtiring.
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-5">
        <div className="space-y-4 lg:col-span-3">
          <section className="card">
            <h2 className="mb-3 font-semibold">Buyurtmalar</h2>
            {!orders?.length ? (
              <p className="text-sm text-slate-600">Hali buyurtma yo&apos;q.</p>
            ) : (
              <ul className="divide-y text-sm">
                {orders.map((o) => {
                  const f = finBy.get(o.id);
                  const st = ORDER_STATUS[o.status as OrderStatus];
                  return (
                    <li key={o.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                      <div>
                        <Link href={`/buyurtmalar/${o.id}`} className="font-medium text-brand-600 hover:underline">{o.number}</Link>
                        <span className={`ml-2 rounded px-1.5 py-0.5 text-xs ${st.badge}`}>{st.label}</span>
                        {o.is_test && <span className="ml-2 rounded bg-slate-200 px-1.5 text-xs">TEST</span>}
                        <div className="text-xs text-slate-500">
                          {formatDate(o.created_at)}
                          {o.deadline && <> · Muddat: {formatDate(o.deadline)}</>}
                          {one<{ full_name: string }>(o.manager) && <> · {one<{ full_name: string }>(o.manager)?.full_name}</>}
                        </div>
                      </div>
                      <div className="text-right">
                        <div>{formatSum(o.sale_total - o.discount)}</div>
                        {money && f && f.customer_debt > 0 && (
                          <div className="text-xs text-rose-700">Qarz: {formatSum(f.customer_debt)}</div>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section className="card">
            <h2 className="mb-3 font-semibold">Murojaatlar (lidlar)</h2>
            {!leads?.length ? (
              <p className="text-sm text-slate-600">Lid yo&apos;q.</p>
            ) : (
              <ul className="divide-y text-sm">
                {leads.map((l) => (
                  <li key={l.id} className={`flex flex-wrap items-center justify-between gap-2 py-2 ${l.merged_into ? "opacity-60" : ""}`}>
                    <div>
                      <Link href={`/lidlar/${l.id}`} className="font-medium text-brand-600 hover:underline">{l.full_name}</Link>
                      <span className="ml-2 text-xs text-slate-500">{SOURCE_LABEL[l.source as LeadSource]}</span>
                      <div className="text-xs text-slate-500">
                        {formatDate(l.created_at)}
                        {l.interest && <> · {l.interest}</>}
                        {one<{ full_name: string }>(l.assignee) && <> · {one<{ full_name: string }>(l.assignee)?.full_name}</>}
                      </div>
                    </div>
                    <span className="text-xs">
                      {l.merged_into ? "Birlashtirilgan" : STAGE_LABEL[l.stage as LeadStage]}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="card">
            <h2 className="mb-3 font-semibold">Tarix</h2>
            {!timeline.length ? (
              <p className="text-sm text-slate-600">Hali harakat yo&apos;q.</p>
            ) : (
              <ol className="space-y-3">
                {timeline.slice(0, 150).map((t, i) => (
                  <li key={i} className="flex gap-3 text-sm">
                    <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-slate-100 text-xs">{t.icon}</span>
                    <div className="min-w-0">
                      <p className="whitespace-pre-wrap">
                        {t.href ? <Link href={t.href} className="hover:underline">{t.text}</Link> : t.text}
                      </p>
                      <p className="text-xs text-slate-500">
                        {t.sub && <>{t.sub} · </>}
                        {formatDateTime(t.at)}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </div>

        <aside className="space-y-4 lg:col-span-2">
          {canEdit && (
            <CustomerEditForm
              customerId={customer.id}
              initial={{ full_name: customer.full_name, address: customer.address, notes: customer.notes }}
            />
          )}
          {can(member, "orders.view_all") && can(member, "orders.edit") && <MergeCustomerForm customerId={customer.id} />}
        </aside>
      </div>
    </div>
  );
}

function Kpi({ label, value, tone }: { label: string; value: string; tone?: "bad" | "warn" }) {
  return (
    <div className="card p-3">
      <p className="text-xs text-slate-500">{label}</p>
      <p className={`text-lg font-semibold ${tone === "bad" ? "text-rose-700" : tone === "warn" ? "text-amber-700" : ""}`}>{value}</p>
    </div>
  );
}
