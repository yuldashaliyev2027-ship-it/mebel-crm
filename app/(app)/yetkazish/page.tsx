import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { tashkentToday } from "@/lib/money";
import { DeliveryCard, type DeliveryRow } from "./DeliveryCard";
import { ScheduleForm } from "./ScheduleForm";

const WEEKDAY = ["Yak", "Dush", "Sesh", "Chor", "Pay", "Jum", "Shan"];

export default async function DeliveriesPage({ searchParams }: { searchParams: Promise<{ kun?: string }> }) {
  const { member, company } = await getSession();
  const dispatcher = can(member, "deliveries.view_all") || can(member, "deliveries.edit");
  const driver = member.role === "driver";
  if (!dispatcher && !driver) redirect("/?xato=ruxsat");

  const { kun } = await searchParams;
  const today = tashkentToday();
  const day = kun && /^\d{4}-\d{2}-\d{2}$/.test(kun) ? kun : today;
  const supabase = await createClient();

  // Haydovchi: bugun va keyingi 2 kun; dispetcher: tanlangan kun
  const from = dispatcher ? day : today;
  const to = dispatcher ? day : tashkentToday(2);
  const { data: rows, error } = await supabase.rpc("my_deliveries", { p_company: company.id, p_from: from, p_to: to });
  const deliveries = (rows ?? []) as (DeliveryRow & { driver_id: string | null })[];

  let readyOrders: { id: string; label: string }[] = [];
  let drivers: { id: string; full_name: string }[] = [];
  if (can(member, "deliveries.edit")) {
    const [{ data: ready }, { data: active }, { data: staff }] = await Promise.all([
      supabase.from("orders").select("id, number, delivery_address, customer:customers(full_name)").eq("status", "ready").order("number"),
      supabase.from("deliveries").select("order_id").in("status", ["planned", "on_the_way"]),
      supabase.from("members").select("id, full_name, role").eq("is_active", true).order("full_name"),
    ]);
    const busy = new Set((active ?? []).map((a) => a.order_id));
    const one = <T,>(x: T | T[] | null): T | null => (Array.isArray(x) ? (x[0] ?? null) : x);
    readyOrders = (ready ?? [])
      .filter((o) => !busy.has(o.id))
      .map((o) => ({
        id: o.id,
        label: `${o.number} · ${one(o.customer as { full_name: string } | null)?.full_name ?? ""}${o.delivery_address ? ` · ${o.delivery_address}` : ""}`,
      }));
    drivers = (staff ?? [])
      .sort((a, b) => Number(b.role === "driver") - Number(a.role === "driver"))
      .map((s) => ({ id: s.id, full_name: s.role === "driver" ? s.full_name : `${s.full_name} (haydovchi emas)` }));
  }

  const days = Array.from({ length: 7 }, (_, i) => tashkentToday(i - 1));

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">{dispatcher ? "Yetkazish" : "Mening yetkazishlarim"}</h1>

      {dispatcher && (
        <div className="flex gap-2 overflow-x-auto">
          {days.map((d) => {
            const wd = WEEKDAY[new Date(`${d}T12:00:00Z`).getUTCDay()];
            return (
              <Link
                key={d}
                href={`/yetkazish?kun=${d}`}
                className={`shrink-0 rounded-lg px-3 py-2 text-center text-sm ${
                  d === day ? "bg-ink text-white" : "border border-slate-300 bg-white hover:bg-slate-50"
                }`}
              >
                <div className="text-xs opacity-70">{d === today ? "Bugun" : wd}</div>
                <div className="font-medium">{d.slice(8)}.{d.slice(5, 7)}</div>
              </Link>
            );
          })}
        </div>
      )}

      {error && <p className="text-sm text-red-600">{error.message}</p>}

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-3 lg:col-span-2">
          {deliveries.length === 0 ? (
            <div className="card text-sm text-slate-500">
              {dispatcher ? "Bu kunga yetkazish rejalashtirilmagan." : "Yaqin kunlarda yetkazish yo'q."}
            </div>
          ) : (
            deliveries.map((d) => (
              <DeliveryCard
                key={d.id}
                d={d}
                companyId={company.id}
                canAct={can(member, "deliveries.edit") || d.driver_id === member.id}
                showOrderLink={can(member, "orders.view_all") || can(member, "orders.edit")}
              />
            ))
          )}
        </div>

        {can(member, "deliveries.edit") && (
          <aside className="card h-fit space-y-3">
            <h2 className="font-semibold">Yangi yetkazish</h2>
            <p className="text-xs text-slate-500">Faqat &quot;Tayyor&quot; holatidagi buyurtmalar chiqadi.</p>
            <ScheduleForm orders={readyOrders} drivers={drivers} compact />
          </aside>
        )}
      </div>
    </div>
  );
}
