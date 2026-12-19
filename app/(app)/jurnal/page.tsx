import { createClient } from "@/lib/supabase/server";
import { requirePerm } from "@/lib/session";
import { formatDateTimeFull } from "@/lib/format";

const ENTITY: Record<string, string> = {
  members: "Xodim",
  leads: "Lid",
  customers: "Mijoz",
  factories: "Zavod",
  products: "Mahsulot",
  product_costs: "Mahsulot tannarxi",
  orders: "Buyurtma",
  order_items: "Buyurtma qatori",
  order_item_costs: "Qator tannarxi",
  order_stages: "Ishlab chiqarish bosqichi",
  payments: "To'lov",
  deliveries: "Yetkazish",
};
const ACTION: Record<string, string> = { insert: "qo'shdi", update: "o'zgartirdi", delete: "o'chirdi" };

export default async function LogPage() {
  await requirePerm("log.view");
  const supabase = await createClient();

  const [{ data: rows }, { data: members }] = await Promise.all([
    supabase
      .from("activity_log")
      .select("id, actor_id, entity, action, diff, created_at")
      .order("created_at", { ascending: false })
      .limit(200),
    supabase.from("members").select("user_id, full_name"),
  ]);
  const who = new Map(members?.map((m) => [m.user_id, m.full_name]));

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold">Harakatlar jurnali</h1>
        <p className="text-sm text-slate-600">Oxirgi 200 ta o&apos;zgarish. Jurnalni hech kim tahrirlay yoki o&apos;chira olmaydi.</p>
      </div>
      <div className="card divide-y divide-slate-100 p-0">
        {rows?.map((r) => (
          <details key={r.id} className="px-4 py-3 text-sm">
            <summary className="cursor-pointer">
              <span className="text-slate-500">
                {formatDateTimeFull(r.created_at)}
              </span>{" "}
              · <b>{who.get(r.actor_id) ?? "Tizim"}</b> {ENTITY[r.entity] ?? r.entity}{" "}
              {ACTION[r.action] ?? r.action}
            </summary>
            <pre className="mt-2 overflow-x-auto rounded bg-slate-50 p-2 text-xs">
              {JSON.stringify(r.diff, null, 2)}
            </pre>
          </details>
        ))}
        {!rows?.length && <p className="p-4 text-sm text-slate-500">Hozircha yozuv yo&apos;q.</p>}
      </div>
    </div>
  );
}
