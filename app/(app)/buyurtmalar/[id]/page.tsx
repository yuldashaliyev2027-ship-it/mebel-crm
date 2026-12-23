import Link from "next/link";
import { one } from "@/lib/one";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireAnyPerm } from "@/lib/session";
import { can } from "@/lib/permissions";
import { formatPhone, formatSum } from "@/lib/leads";
import { EDITABLE, formatSize, IN_FACTORY, ORDER_STATUS, type OrderStatus } from "@/lib/orders";
import { StatusActions } from "./StatusActions";
import { TelegramLink } from "@/components/TelegramLink";
import { deepLink } from "@/lib/telegram";
import { FactoryPicker } from "./FactoryPicker";
import { ProductionPanel, type StageEntry } from "./ProductionPanel";
import { PaymentPanel, type PaymentRow } from "./PaymentPanel";
import { ScheduleForm } from "../../yetkazish/ScheduleForm";
import { DELIVERY_STATUS, formatDateTime, type DeliveryStatus, type PaymentKind, type PaymentMethod } from "@/lib/money";
import type { ProductionStage } from "@/lib/production";
import { formatDate } from "@/lib/format";

export default async function OrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { member, company } = await requireAnyPerm("orders.edit", "orders.view_all", "production.edit");
  const supabase = await createClient();
  const canCost = can(member, "costs.view");
  const canFactory = can(member, "factories.view") || can(member, "factories.edit");

  const [{ data: order }, { data: items }, { data: fin }, factoriesRes, { data: stages }, paymentsRes, { data: deliveries }] = await Promise.all([
    supabase
      .from("orders")
      .select(
        "id, is_test, number, status, sale_total, discount, deadline, factory_due, delivery_address, notes, created_at, lead_id, factory_id, customer:customers(id, full_name, phone, address, telegram_chat_id, telegram_link_code), manager:members!manager_id(full_name), factory:factories(name, phone, contact_person)",
      )
      .eq("id", id)
      .maybeSingle(),
    supabase
      .from("order_items")
      .select("id, title, width_mm, height_mm, depth_mm, material, color, qty, sale_price, sketch_url, notes, cost:order_item_costs(cost_price)")
      .eq("order_id", id)
      .order("id"),
    supabase.from("order_finance").select("*").eq("order_id", id).maybeSingle(),
    canFactory ? supabase.from("factories").select("id, name").order("name") : Promise.resolve({ data: null }),
    supabase
      .from("order_stages")
      .select("id, stage, started_at, finished_at, note, photos, changed_by_factory, author:members!changed_by(full_name)")
      .eq("order_id", id)
      .order("started_at", { ascending: false }),
    can(member, "money.view")
      ? supabase
          .from("payments")
          .select("id, direction, kind, amount, method, paid_at, note, voided_at, void_reason, author:members!created_by(full_name)")
          .eq("order_id", id)
          .order("paid_at", { ascending: false })
      : Promise.resolve({ data: null }),
    supabase
      .from("deliveries")
      .select("id, status, scheduled_at, delivered_at, collected_amount, failed_reason, note, handover_photo_url, driver:members!driver_id(full_name)")
      .eq("order_id", id)
      .order("scheduled_at", { ascending: false }),
  ]);
  if (!order) notFound();
  const customer = one<{
      id: string; full_name: string; phone: string; address: string | null;
      telegram_chat_id: number | null; telegram_link_code: string;
    }>(order.customer);
  const factory = one<{ name: string; phone: string | null; contact_person: string | null }>(order.factory);
  const manager = one<{ full_name: string }>(order.manager);
  const status = order.status as OrderStatus;

  // Eskizlar uchun vaqtinchalik havolalar (1 soat)
  const stagePhotos = (stages ?? []).flatMap((s) => (s.photos as string[]) ?? []);
  const handover = (deliveries ?? []).map((d) => d.handover_photo_url).filter((p): p is string => !!p);
  const paths = [...(items ?? []).map((i) => i.sketch_url).filter((p): p is string => !!p), ...stagePhotos, ...handover];
  const signed = new Map<string, string>();
  if (paths.length) {
    const { data } = await supabase.storage.from("order-files").createSignedUrls(paths, 3600);
    data?.forEach((d) => {
      if (d.path && d.signedUrl) signed.set(d.path, d.signedUrl);
    });
  }

  const editable = EDITABLE.includes(status) && can(member, "orders.edit");
  const history: StageEntry[] = (stages ?? []).map((s) => ({
    id: s.id,
    stage: s.stage as ProductionStage,
    started_at: s.started_at,
    finished_at: s.finished_at,
    note: s.note,
    by_factory: s.changed_by_factory,
    author: one<{ full_name: string }>(s.author)?.full_name ?? null,
    photos: ((s.photos as string[]) ?? []).map((p) => signed.get(p)).filter((u): u is string => !!u),
  }));
  const inFactory = IN_FACTORY.includes(status);
  const payments: PaymentRow[] | null = paymentsRes.data
    ? paymentsRes.data.map((p) => ({
        ...p,
        kind: p.kind as PaymentKind,
        method: p.method as PaymentMethod,
        author: one<{ full_name: string }>(p.author)?.full_name ?? null,
      }))
    : null;
  const activeDelivery = (deliveries ?? []).some((d) => d.status === "planned" || d.status === "on_the_way");
  let drivers: { id: string; full_name: string }[] = [];
  if (status === "ready" && !activeDelivery && can(member, "deliveries.edit")) {
    const { data: staff } = await supabase.from("members").select("id, full_name, role").eq("is_active", true).order("full_name");
    drivers = (staff ?? [])
      .sort((a, b) => Number(b.role === "driver") - Number(a.role === "driver"))
      .map((s) => ({ id: s.id, full_name: s.full_name }));
  }
  const factoryDaysLeft = order.factory_due
    ? Math.round((Date.parse(order.factory_due) - Date.parse(new Date(Date.now() + 5 * 3_600_000).toISOString().slice(0, 10))) / 86_400_000)
    : null;

  return (
    <div className="max-w-5xl space-y-4">

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-3 text-2xl font-bold">
            {order.number}
            {order.is_test && <span className="text-sm text-amber-800">TEST · to‘lov yopiq</span>}
            <span className={`rounded px-2 py-0.5 text-sm font-medium ${ORDER_STATUS[status].badge}`}>
              {ORDER_STATUS[status].label}
            </span>
          </h1>
          <p className="text-sm text-slate-600">
            {formatDate(order.created_at)} · Menejer:{" "}
            {manager?.full_name ?? "—"}
            {order.lead_id && (
              <> · <Link href={`/lidlar/${order.lead_id}`} className="text-brand-600 hover:underline">lid</Link></>
            )}
          </p>
        </div>
        {editable && <Link href={`/buyurtmalar/${order.id}/tahrir`} className="btn-ghost">Tahrirlash</Link>}
      </div>

      <StatusActions orderId={order.id} status={status} hasFactory={!!order.factory_id} />

      {(inFactory || history.length > 0) && (
        <ProductionPanel
          orderId={order.id}
          companyId={company.id}
          history={history}
          factoryDue={order.factory_due}
          factoryDaysLeft={factoryDaysLeft}
          canEdit={can(member, "production.edit")}
          active={inFactory}
        />
      )}

      {(() => {
        const active = !["delivered", "closed", "cancelled"].includes(status);
        const factoryLate = !!order.factory_due && !!order.deadline && order.factory_due > order.deadline
          && ["sent_to_factory", "in_production"].includes(status);
        const costMissing = canCost && status !== "cancelled" ? (fin?.cost_missing ?? 0) : 0;
        const advPending = fin?.advance_unconfirmed ?? 0;
        if (!factoryLate && !(active && !order.deadline) && !costMissing && !advPending) return null;
        return (
          <div className="space-y-2 text-sm">
            {factoryLate && (
              <p className="rounded-lg bg-rose-50 px-4 py-3 text-rose-800">
                Zavod muddati ({formatDate(order.factory_due)}) mijozga va&apos;da qilingan sanadan ({formatDate(order.deadline)})
                kech. Mijoz bilan muddatni qayta kelishing yoki zavod bilan tezlashtirishni gaplashing.
              </p>
            )}
            {active && !order.deadline && (
              <p className="rounded-lg bg-amber-50 px-4 py-3 text-amber-900">
                Mijozga va&apos;da qilingan muddat kiritilmagan — kechikish xavfini nazorat qilib bo&apos;lmaydi.
              </p>
            )}
            {costMissing > 0 && (
              <p className="rounded-lg bg-amber-50 px-4 py-3 text-amber-900">
                {costMissing} ta mahsulotda tannarx kiritilmagan
                {(fin?.cost_suspicious ?? 0) > 0 ? ` (${fin?.cost_suspicious} tasida 1 000 so'mdan kam qiymat turibdi)` : ""} —
                foyda hisoblanmaydi. Zavodning haqiqiy narxini kiriting.
              </p>
            )}
            {advPending > 0 && (
              <p className="rounded-lg bg-amber-50 px-4 py-3 text-amber-900">
                Tashqi manbada {formatSum(fin?.expected_advance ?? 0)} avans ko&apos;rsatilgan, kassada {formatSum(advPending)} tasdiqlanmagan.
                Pul tushganini (chek yoki karta tushumi) tekshirib, pastda &quot;Avansni tasdiqlash&quot; orqali kiriting.
              </p>
            )}
          </div>
        );
      })()}

      <div className="grid gap-4 md:grid-cols-3">
        <section className="card space-y-1 text-sm">
          <h2 className="mb-1 font-semibold">Mijoz</h2>
          {customer ? (
            <Link href={`/mijozlar/${customer.id}`} className="font-medium text-brand-600 hover:underline">{customer.full_name}</Link>
          ) : null}
          {customer?.phone && (
            <a href={`tel:${customer.phone}`} className="text-brand-600 hover:underline">{formatPhone(customer.phone)}</a>
          )}
          <p className="text-slate-600">{order.delivery_address ?? customer?.address ?? "Manzil yo'q"}</p>
          <p>Muddat: <b>{order.deadline ? formatDate(order.deadline) : "belgilanmagan"}</b></p>
          {order.factory_due && <p className="text-slate-600">Zavod muddati: {formatDate(order.factory_due)}</p>}
          {customer && (
            <div className="pt-2">
              <TelegramLink
                url={deepLink(customer.telegram_link_code, "c")}
                connected={!!customer.telegram_chat_id}
                shareText={`Assalomu alaykum! ${order.number} buyurtmangiz holatini Telegram'da kuzatib boring — havolani bosib "Start"ni bosing:`}
                compact
              />
            </div>
          )}
        </section>

        <section className="card space-y-1 text-sm">
          <h2 className="mb-1 font-semibold">Zavod</h2>
          {canFactory ? (
            <>
              {factory ? (
                <>
                  <p className="font-medium">{factory.name}</p>
                  {factory.contact_person && <p>{factory.contact_person}</p>}
                  {factory.phone && (
                    <a href={`tel:${factory.phone}`} className="text-brand-600 hover:underline">{formatPhone(factory.phone)}</a>
                  )}
                </>
              ) : (
                <p className="text-amber-700">Zavod tanlanmagan</p>
              )}
              {factoriesRes.data && ["draft", "confirmed", "advance_paid"].includes(status) && (
                <FactoryPicker orderId={order.id} current={order.factory_id} factories={factoriesRes.data} />
              )}
            </>
          ) : (
            <p className="text-slate-500">Zavodni koordinator belgilaydi.</p>
          )}
        </section>

        <section className="card space-y-1 text-sm">
          <h2 className="mb-1 font-semibold">Pul</h2>
          <Row label="Summa" value={formatSum(fin?.revenue ?? order.sale_total - order.discount)} bold />
          {order.discount > 0 && <Row label="Chegirma" value={formatSum(order.discount)} />}
          <Row label="Mijoz to'lagan" value={formatSum(fin?.paid_by_customer ?? 0)} />
          <Row
            label="Mijoz qarzi"
            value={formatSum(fin?.customer_debt ?? 0)}
            tone={(fin?.customer_debt ?? 0) > 0 ? "text-rose-700" : undefined}
          />
          {canCost && (
            <>
              <hr className="my-2 border-slate-100" />
              <Row
                label="Tannarx"
                value={fin?.cost_total != null ? formatSum(fin.cost_total) : (fin?.cost_missing ?? 0) > 0 && (fin?.items_count ?? 0) > (fin?.cost_missing ?? 0) ? `to'liq emas (${fin?.cost_missing} ta mahsulotda yo'q)` : "kiritilmagan"}
                tone={fin?.cost_total == null ? "text-amber-700" : undefined}
              />
              <Row label="Zavodga qarz" value={fin?.factory_debt != null ? formatSum(fin.factory_debt) : "—"} />
              <Row
                label="Foyda"
                value={fin?.profit != null ? formatSum(fin.profit) : "—"}
                bold
                tone={(fin?.profit ?? 0) >= 0 ? "text-emerald-700" : "text-rose-700"}
              />
            </>
          )}
        </section>
      </div>

      {payments && (
        <PaymentPanel
          orderId={order.id}
          payments={payments}
          debt={Math.max(0, fin?.customer_debt ?? 0)}
          factoryDebt={canCost ? (fin?.factory_debt ?? null) : null}
          canEdit={!order.is_test && can(member, "money.edit")}
          canCost={canCost}
          acceptsPayments={!["draft", "cancelled", "closed"].includes(status)}
          pendingAdvance={fin?.advance_unconfirmed ?? 0}
        />
      )}

      {((deliveries?.length ?? 0) > 0 || drivers.length > 0) && (
        <section className="card space-y-3">
          <h2 className="font-semibold">Yetkazish</h2>
          {deliveries?.map((d) => {
            const st = DELIVERY_STATUS[d.status as DeliveryStatus];
            const photo = d.handover_photo_url ? signed.get(d.handover_photo_url) : null;
            return (
              <div key={d.id} className="flex flex-wrap items-start justify-between gap-3 text-sm">
                <div>
                  <span className={`mr-2 rounded px-2 py-0.5 text-xs ${st.badge}`}>{st.label}</span>
                  {formatDateTime(d.scheduled_at)}
                  {one<{ full_name: string }>(d.driver)?.full_name && <> · {one<{ full_name: string }>(d.driver)?.full_name}</>}
                  {d.collected_amount > 0 && <span className="text-emerald-700"> · olindi {formatSum(d.collected_amount)}</span>}
                  {d.failed_reason && <p className="text-rose-700">Sabab: {d.failed_reason}</p>}
                  {d.note && <p className="text-slate-600">{d.note}</p>}
                </div>
                {photo && (
                  <a href={photo} target="_blank" rel="noopener noreferrer">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={photo} alt="Topshirish rasmi" className="h-20 w-20 rounded-lg object-cover" />
                  </a>
                )}
              </div>
            );
          })}
          {drivers.length > 0 && (
            <div className="rounded-lg bg-slate-50 p-3">
              <p className="mb-2 text-sm font-medium">Yetkazishni rejalash</p>
              <ScheduleForm orderId={order.id} drivers={drivers} />
            </div>
          )}
          {activeDelivery && (
            <Link href="/yetkazish" className="text-sm text-brand-600 hover:underline">Yetkazish sahifasida boshqarish →</Link>
          )}
        </section>
      )}

      <section className="card overflow-x-auto p-0">
        <table className="w-full text-sm">
          <thead className="border-b border-slate-200 text-left text-xs uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">Mahsulot</th>
              <th className="px-4 py-3">O&apos;lcham</th>
              <th className="px-4 py-3">Material / rang</th>
              <th className="px-4 py-3 text-right">Soni</th>
              <th className="px-4 py-3 text-right">Narx</th>
              {canCost && <th className="px-4 py-3 text-right">Zavod narxi</th>}
              <th className="px-4 py-3">Eskiz</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {items?.map((i) => {
              const cost = one<{ cost_price: number }>(i.cost);
              const url = i.sketch_url ? signed.get(i.sketch_url) : null;
              return (
                <tr key={i.id}>
                  <td className="px-4 py-3">
                    <div className="font-medium">{i.title}</div>
                    {i.notes && <div className="text-xs text-slate-500">{i.notes}</div>}
                  </td>
                  <td className="px-4 py-3">{formatSize(i.width_mm, i.height_mm, i.depth_mm) || "—"}</td>
                  <td className="px-4 py-3">{[i.material, i.color].filter(Boolean).join(", ") || "—"}</td>
                  <td className="px-4 py-3 text-right">{i.qty}</td>
                  <td className="px-4 py-3 text-right">{formatSum(i.sale_price)}</td>
                  {canCost && (
                    <td className="px-4 py-3 text-right">
                      {cost ? formatSum(cost.cost_price) : <span className="text-amber-700">yo&apos;q</span>}
                    </td>
                  )}
                  <td className="px-4 py-3">
                    {url ? (
                      <a href={url} target="_blank" rel="noopener noreferrer" className="text-brand-600 hover:underline">
                        Ochish
                      </a>
                    ) : (
                      "—"
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>

      {order.notes && (
        <section className="card text-sm">
          <h2 className="mb-1 font-semibold">Izoh</h2>
          <p className="whitespace-pre-wrap">{order.notes}</p>
        </section>
      )}
    </div>
  );
}

function Row({ label, value, bold, tone }: { label: string; value: string; bold?: boolean; tone?: string }) {
  return (
    <p className="flex justify-between gap-3">
      <span className="text-slate-600">{label}</span>
      <span className={`${bold ? "font-semibold" : ""} ${tone ?? ""}`}>{value}</span>
    </p>
  );
}
