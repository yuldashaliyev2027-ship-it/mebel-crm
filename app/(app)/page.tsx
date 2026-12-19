import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { contactLabel, formatPhone } from "@/lib/leads";

const sum = (n: number) => new Intl.NumberFormat("uz-UZ").format(n) + " so'm";

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ xato?: string }>;
}) {
  const { member } = await getSession();
  const { xato } = await searchParams;
  const supabase = await createClient();

  // RLS har xodimga faqat o'ziga ruxsat etilganini qaytaradi
  // Toshkent bo'yicha bugun kun oxirigacha
  const endOfToday = new Date(
    new Date(Date.now() + 5 * 3_600_000).toISOString().slice(0, 10) + "T23:59:59+05:00",
  ).toISOString();

  const [leads, activeOrders, late, finance, calls] = await Promise.all([
    supabase.from("leads").select("id", { count: "exact", head: true }).eq("stage", "new"),
    supabase
      .from("orders")
      .select("id", { count: "exact", head: true })
      .not("status", "in", "(delivered,closed,cancelled,draft)"),
    supabase.from("late_orders").select("id, number, deadline, days_left").order("days_left").limit(5),
    can(member, "money.view")
      ? supabase.from("order_finance").select("customer_debt, profit")
      : Promise.resolve({ data: null }),
    can(member, "leads.edit") || can(member, "leads.view_all")
      ? supabase
          .from("leads")
          .select("id, full_name, phone, interest, next_contact_at")
          .eq("assigned_to", member.id)
          .in("stage", ["new", "contacted", "offer"])
          .lte("next_contact_at", endOfToday)
          .order("next_contact_at")
          .limit(10)
      : Promise.resolve({ data: null }),
  ]);

  const debt = finance.data?.reduce((a, r) => a + Math.max(0, r.customer_debt ?? 0), 0) ?? null;
  const profit = can(member, "costs.view")
    ? (finance.data?.reduce((a, r) => a + (r.profit ?? 0), 0) ?? 0)
    : null;

  const tiles = [
    { label: "Yangi lidlar", value: String(leads.count ?? 0) },
    { label: "Faol buyurtmalar", value: String(activeOrders.count ?? 0) },
    { label: "Kechikish xavfi", value: String(late.data?.length ?? 0), warn: (late.data?.length ?? 0) > 0 },
    ...(debt !== null ? [{ label: "Mijozlar qarzi", value: sum(debt) }] : []),
    ...(profit !== null ? [{ label: "Sof foyda (jami)", value: sum(profit) }] : []),
  ];

  return (
    <div className="space-y-6">
      {xato === "ruxsat" && (
        <div className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-800">
          Bu bo&apos;limga ruxsatingiz yo&apos;q. Kompaniya egasiga murojaat qiling.
        </div>
      )}

      <h1 className="text-2xl font-bold">Xayrli kun, {member.full_name.split(" ")[0]}!</h1>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        {tiles.map((t) => (
          <div key={t.label} className={`card ${"warn" in t && t.warn ? "border-amber-300 bg-amber-50" : ""}`}>
            <div className="text-xs text-slate-500">{t.label}</div>
            <div className="mt-1 text-xl font-bold">{t.value}</div>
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
              <li key={o.id} className="flex justify-between py-2">
                <span className="font-medium">{o.number}</span>
                <span className={o.days_left < 0 ? "text-red-600" : "text-amber-700"}>
                  {o.days_left < 0 ? `${-o.days_left} kun kechikdi` : `${o.days_left} kun qoldi`}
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
