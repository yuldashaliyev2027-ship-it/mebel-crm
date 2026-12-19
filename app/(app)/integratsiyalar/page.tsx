import { headers } from "next/headers";
import { requirePerm } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { META_VERIFY_TOKEN, metaEnabled } from "@/lib/meta";
import { MetaConnectForm } from "./MetaConnectForm";
import { deleteMetaPage, setMetaAssignee, toggleMetaPage } from "./actions";

type PageRow = {
  id: string;
  page_id: string;
  page_name: string | null;
  default_assignee: string | null;
  is_active: boolean;
  leads_count: number;
  last_lead_at: string | null;
  last_error: string | null;
};

export default async function IntegrationsPage() {
  const { company } = await requirePerm("team.manage");
  const supabase = await createClient();
  const [{ data: pages }, { data: members }] = await Promise.all([
    supabase
      .from("meta_pages")
      .select("id, page_id, page_name, default_assignee, is_active, leads_count, last_lead_at, last_error")
      .eq("company_id", company.id)
      .order("created_at"),
    supabase
      .from("members")
      .select("id, full_name")
      .eq("company_id", company.id)
      .eq("is_active", true)
      .order("full_name"),
  ]);

  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "";
  const webhookUrl = `https://${host}/api/meta/webhook`;
  const enabled = metaEnabled();
  const rows = (pages ?? []) as PageRow[];
  const people = members ?? [];

  return (
    <div className="max-w-3xl space-y-4">
      <h1 className="text-2xl font-bold">Integratsiyalar</h1>

      <section className="card space-y-4">
        <div>
          <h2 className="text-lg font-semibold">Facebook / Instagram lid formalari</h2>
          <p className="text-sm text-slate-600">
            Reklamadagi lid formasi to&apos;ldirilishi bilan mijoz shu yerdagi &quot;Lidlar&quot;ga tushadi va mas&apos;ulga
            Telegram&apos;da xabar boradi.
          </p>
        </div>

        {!enabled && (
          <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
            Sozlanmagan: Vercel&apos;da <b>META_APP_SECRET</b> va <b>META_VERIFY_TOKEN</b> kerak.
          </p>
        )}

        <div className="space-y-1 rounded-lg bg-slate-50 p-3 text-sm">
          <p className="font-medium">Meta ilovasidagi Webhooks sozlamasi uchun:</p>
          <p>Callback URL: <code className="break-all">{webhookUrl}</code></p>
          {META_VERIFY_TOKEN && <p>Verify token: <code className="break-all">{META_VERIFY_TOKEN}</code></p>}
          <p>Obyekt: <b>Page</b>, maydon: <b>leadgen</b></p>
        </div>

        {rows.length > 0 && (
          <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
            {rows.map((p) => (
              <li key={p.id} className="space-y-2 p-3 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`h-2 w-2 rounded-full ${p.is_active ? "bg-emerald-500" : "bg-slate-300"}`} />
                  <span className="font-medium">{p.page_name ?? p.page_id}</span>
                  <span className="text-slate-500">· {p.leads_count} ta lid</span>
                  {p.last_lead_at && (
                    <span className="text-slate-500">
                      · oxirgisi {new Date(p.last_lead_at).toLocaleString("uz-UZ", { timeZone: "Asia/Tashkent" })}
                    </span>
                  )}
                </div>
                {p.last_error && <p className="rounded bg-rose-50 p-2 text-xs text-rose-800">Xato: {p.last_error}</p>}
                <div className="flex flex-wrap items-center gap-2">
                  <form action={setMetaAssignee.bind(null, p.id)} className="flex items-center gap-2">
                    <select name="default_assignee" defaultValue={p.default_assignee ?? ""} className="input py-1 text-sm">
                      <option value="">Hech kimga</option>
                      {people.map((m) => (
                        <option key={m.id} value={m.id}>{m.full_name}</option>
                      ))}
                    </select>
                    <button className="btn-ghost text-sm">Saqlash</button>
                  </form>
                  <form action={toggleMetaPage.bind(null, p.id, !p.is_active)}>
                    <button className="btn-ghost text-sm">{p.is_active ? "To'xtatish" : "Yoqish"}</button>
                  </form>
                  <form action={deleteMetaPage.bind(null, p.id)}>
                    <button className="btn-ghost text-sm text-rose-700">Uzish</button>
                  </form>
                </div>
              </li>
            ))}
          </ul>
        )}

        <div className="border-t border-slate-100 pt-4">
          <h3 className="mb-3 font-medium">{rows.length ? "Yana sahifa ulash" : "Sahifani ulash"}</h3>
          <MetaConnectForm members={people} disabled={!enabled} />
        </div>
      </section>
    </div>
  );
}
