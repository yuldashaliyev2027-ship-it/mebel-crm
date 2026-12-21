import Link from "next/link";
import { addDays, tashkentDayStart } from "@/lib/period";
import { createClient } from "@/lib/supabase/server";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { contactLabel, formatPhone } from "@/lib/leads";
import { formatSum } from "@/lib/format";

const sum = (n: number) => formatSum(n);

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ xato?: string }>;
}) {
  const { member } = await getSession();
  const { xato } = await searchParams;
  const supabase = await createClient();

  // RLS har xodimga faqat o'ziga ruxsat etilganini qaytaradi
  // Toshkent bo'yicha bugun oxirigacha — yarim ochiq: ertangi 00:00 dan oldin (P0-03)
  const startOfTomorrow = tashkentDayStart(addDays(new Date(Date.now() + 5 * 3_600_000).toISOString().slice(0, 10), 1));

  const [leads, activeOrders, late, finance, calls] = await Promise.all([
    supabase.from("leads").select("id", { count: "exact", head: true }).eq("stage", "new"),
    supabase
      .from("orders")
      .select("id", { count: "exact", head: true })
      .not("status", "in", "(delivered,closed,cancelled,draft)"),
    supabase
      .from("late_orders")
      .select("id, number, deadline, days_left, factory_due, factory_after_deadline")
      .order("days_left")
      .limit(8),
    can(member, "money.view")
      ? supabase
          .from("order_finance")
          .select("customer_debt, profit, recognized, cost_missing, advance_unconfirmed, status, is_test")
          .eq("is_test", false)
          .not("status", "in", "(draft,cancelled)")
      : Promise.resolve({ data: null }),
    can(member, "leads.edit") || can(member, "leads.view_all")
      ? supabase
          .from("leads")
          .select("id, full_name, phone, interest, next_contact_at")
          .eq("assigned_to", member.id)
          .in("stage", ["new", "contacted", "offer"])
          .lt("next_contact_at", startOfTomorrow)
          .order("next_contact_at")
          .limit(10)
      : Promise.resolve({ data: null }),
  ]);

  const rows = finance.data ?? [];
  const debt = finance.data ? rows.reduce((a, r) => a + Math.max(0, r.customer_debt ?? 0), 0) : null;
  // Yalpi foyda faqat topshirilgan (tan olingan) va tannarxi to'liq buyurtmalardan
  const canCost = can(member, "costs.view");
  const recognized = rows.filter((r) => r.recognized);
  const profit = canCost && finance.data ? recognized.reduce((a, r) => a + (r.profit ?? 0), 0) : null;
  const profitMissing = canCost ? recognized.filter((r) => r.profit == null).length : 0;
  const costMissing = canCost ? rows.filter((r) => (r.cost_missing ?? 0) > 0).length : 0;
  const advPending = rows.reduce((a, r) => a + (r.advance_unconfirmed ?? 0), 0);

  const tiles = [
    { label: "Yangi lidlar", value: String(leads.count ?? 0) },
    { label: "Faol buyurtmalar", value: String(activeOrders.count ?? 0) },
    { label: "Kechikish xavfi", value: String(late.data?.length ?? 0), warn: (late.data?.length ?? 0) > 0 },
    ...(debt !== null ? [{ label: "Mijozlar qarzi", value: sum(debt) }] : []),
    ...(profit !== null
      ? [{
          label: "Yalpi foyda (topshirilgan)",
          value: sum(profit),
          note: profitMissing > 0 ? `${profitMissing} ta buyurtmada tannarx yo'q — to'liq emas` : undefined,
          warn: profitMissing > 0,
        }]
      : []),
    ...(advPending > 0 ? [{ label: "Tasdiqlanmagan avans", value: sum(advPending), note: "kassaga kirmagan", warn: true }] : []),
  ];

  return (
    <div className="space-y-6">
      {xato === "ruxsat" && (
        <div className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-800">
          Bu bo&apos;limga ruxsatingiz yo&apos;q. Kompaniya egasiga murojaat qiling.
        </div>
      )}

      <h1 className="text-2xl font-bold">Xayrli kun, {member.full_name.split(" ")[0]}!</h1>

      {costMissing > 0 && (
        <Link href="/buyurtmalar" className="block rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-900 hover:bg-amber-100">
          {costMissing} ta buyurtmada tannarx kiritilmagan yoki shubhali (1 000 so&apos;mdan kam). Foyda bu buyurtmalar
          uchun hisoblanmaydi — zavod narxini kiriting.
        </Link>
      )}

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-6">
        {tiles.map((t) => (
          <div key={t.label} className={`card ${"warn" in t && t.warn ? "border-amber-300 bg-amber-50" : ""}`}>
            <div className="text-xs text-slate-500">{t.label}</div>
            <div className="mt-1 text-xl font-bold">{t.value}</div>
            {"note" in t && t.note && <div className="mt-1 text-xs text-amber-800">{t.note}</div>}
          </div>
        ))}
      </div>

      {calls.data && (
        <section className="card">
          <h2 className="mb-3 font-semibold">Bugun bog&apos;lanish kerak</h2>
          {calls.data.length > 0 ? (
            <ul className="divide-y divide-slate-100 text-sm">
              {calls.data.map((l) => {
                const c = contactLabel(l.next_contact_at);
                return (
                  <li key={l.id} className="flex items-center justify-between gap-3 py-2">
                    <Link href={`/lidlar/${l.id}`} className="min-w-0 hover:text-brand-600">
                      <span className="font-medium">{l.full_name}</span>
                      {l.interest && <span className="text-slate-500"> · {l.interest}</span>}
                    </Link>
                    <span className="flex shrink-0 items-center gap-3">
                      <span className={c?.tone === "late" ? "text-rose-600" : "text-amber-700"}>{c?.text}</span>
                      {l.phone && (
                        <a href={`tel:${l.phone}`} className="text-brand-600 hover:underline">
                          {formatPhone(l.phone)}
                        </a>
                      )}
                    </span>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-sm text-slate-500">Bugunga rejalashtirilgan qo&apos;ng&apos;iroq yo&apos;q.</p>
          )}
        </section>
      )}

      <section className="card">
        <h2 className="mb-3 font-semibold">Muddati yaqin yoki o&apos;tgan buyurtmalar</h2>
        {late.data && late.data.length > 0 ? (
          <ul className="divide-y divide-slate-100 text-sm">
            {late.data.map((o) => (
              <li key={o.id} className="flex flex-wrap justify-between gap-2 py-2">
                <Link href={`/buyurtmalar/${o.id}`} className="font-medium hover:text-brand-600">{o.number}</Link>
                <span className="flex flex-wrap gap-3">
                  {o.factory_after_deadline && (
                    <span className="text-red-600">Zavod muddati mijoz sanasidan kech</span>
                  )}
                  <span className={o.days_left < 0 ? "text-red-600" : "text-amber-700"}>
                    {o.days_left < 0 ? `${-o.days_left} kun kechikdi` : `${o.days_left} kun qoldi`}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-slate-500">Hammasi joyida — kechikayotgan buyurtma yo&apos;q.</p>
        )}
      </section>

      {can(member, "team.manage") && (
        <section className="card">
          <h2 className="mb-1 font-semibold">Boshlash</h2>
          <p className="mb-3 text-sm text-slate-600">
            Avval jamoangizni qo&apos;shing: sotuvchi, koordinator, kassir, haydovchi.
          </p>
          <Link href="/jamoa/yangi" className="btn">Xodim qo&apos;shish</Link>
        </section>
      )}
    </div>
  );
}
