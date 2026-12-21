import Link from "next/link";
import { headers } from "next/headers";
import { requirePerm } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { tryCreateAdminClient } from "@/lib/supabase/admin";
import {
  META_VERIFY_TOKEN,
  listForms,
  listPages,
  metaEnabled,
  metaLoginEnabled,
  type FbForm,
  type FbPage,
} from "@/lib/meta";
import { MetaConnectForm } from "./MetaConnectForm";
import { FbPageConnectForm } from "./FbPageConnectForm";
import { CopyField } from "./CopyField";
import {
  deleteMetaPage,
  disconnectFacebook,
  resetInboxToken,
  setInboxAssignee,
  setMetaAssignee,
  toggleMetaPage,
} from "./actions";
import { formatDateTimeFull } from "@/lib/format";

type PageRow = {
  id: string;
  page_id: string;
  page_name: string | null;
  default_assignee: string | null;
  form_ids: string[] | null;
  is_active: boolean;
  leads_count: number;
  last_lead_at: string | null;
  last_error: string | null;
};

const FB_MSG: Record<string, { text: string; ok: boolean }> = {
  ulandi: { text: "Facebook ulandi. Endi sahifani tanlang.", ok: true },
  sahifa: { text: "Sahifa ulandi — formadan tushgan lidlar endi avtomatik keladi.", ok: true },
  bekor: { text: "Facebook'ga kirish bekor qilindi.", ok: false },
  xato: { text: "Facebook bilan ulanib bo'lmadi. Qaytadan urinib ko'ring.", ok: false },
  sozlanmagan: { text: "Vercel'da META_APP_ID va META_APP_SECRET kiritilmagan.", ok: false },
};

export default async function IntegrationsPage({
  searchParams,
}: {
  searchParams: Promise<{ fb?: string; page?: string; qolda?: string }>;
}) {
  const { company } = await requirePerm("team.manage");
  const sp = await searchParams;
  const supabase = await createClient();
  const adm = tryCreateAdminClient(); // P1-05: kalit yo'q bo'lsa tushunarli xabar, 500 emas
  if (!adm.ok) {
    return (
      <div className="mx-auto max-w-3xl">
        <h1 className="mb-2 text-2xl font-bold">Integratsiyalar</h1>
        <p className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900" data-admin-missing>
          Server admin kaliti (SUPABASE_SERVICE_ROLE_KEY) sozlanmagan. Meta va lid havolasi boshqaruvi hozir o&apos;chirilgan; CRM va moliya ishlashda davom etadi.
        </p>
      </div>
    );
  }
  const admin = adm.client;

  const [{ data: pages }, { data: members }, { data: conn }] = await Promise.all([
    supabase
      .from("meta_pages")
      .select("id, page_id, page_name, default_assignee, form_ids, is_active, leads_count, last_lead_at, last_error")
      .eq("company_id", company.id)
      .order("created_at"),
    supabase.from("members").select("id, full_name").eq("company_id", company.id).eq("is_active", true).order("full_name"),
    admin.from("meta_connections").select("fb_user_name, user_token").eq("company_id", company.id).maybeSingle(),
  ]);

  // Universal havola — birinchi ochilganda yaratiladi
  let { data: inbox } = await admin
    .from("lead_inbox").select("token, default_assignee, leads_count, last_lead_at").eq("company_id", company.id).maybeSingle();
  if (!inbox) {
    const r = await admin
      .from("lead_inbox").insert({ company_id: company.id }).select("token, default_assignee, leads_count, last_lead_at").single();
    inbox = r.data;
  }

  const rows = (pages ?? []) as PageRow[];
  const people = members ?? [];
  const byPageId = new Map(rows.map((r) => [r.page_id, r]));

  // Facebook ulangan bo'lsa — sahifalar ro'yxati jonli olinadi
  let fbPages: FbPage[] = [];
  let fbError: string | null = null;
  if (conn) {
    try {
      fbPages = await listPages(conn.user_token as string);
    } catch (e) {
      fbError = (e as Error).message;
    }
  }

  // Tanlangan sahifa formalari
  const chosen = sp.page ? fbPages.find((p) => p.id === sp.page) : undefined;
  let forms: FbForm[] = [];
  let formsError: string | null = null;
  if (chosen) {
    try {
      forms = await listForms(chosen.id, chosen.access_token);
    } catch (e) {
      formsError = (e as Error).message;
    }
  }

  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "";
  const webhookUrl = `https://${host}/api/meta/webhook`;
  const msg = sp.fb ? FB_MSG[sp.fb] : undefined;

  return (
    <div className="max-w-3xl space-y-4">
      <h1 className="text-2xl font-bold">Integratsiyalar</h1>

      {inbox && (
        <section className="card space-y-4">
          <div>
            <h2 className="text-lg font-semibold">Lid qabul qiluvchi havola</h2>
            <p className="text-sm text-slate-600">
              Facebook/Instagram formalarini <b>Make.com</b>, <b>Albato</b> yoki <b>Zapier</b> orqali, sayt formalarini esa
              to&apos;g&apos;ridan-to&apos;g&apos;ri shu havolaga ulang — lid darhol &quot;Lidlar&quot;ga tushadi.
            </p>
          </div>
          <CopyField value={`https://${host}/api/leads/in/${inbox.token}`} />
          <div className="rounded-lg bg-slate-50 p-3 text-xs text-slate-600">
            <p className="mb-1 font-medium text-slate-700">Yuborish usuli: POST, JSON</p>
            <code className="block whitespace-pre-wrap">{`{ "name": "Ali Valiyev", "phone": "+998901234567", "source": "instagram", "izoh": "Oshxona 3 m" }`}</code>
            <p className="mt-1">
              source: instagram, facebook, telegram, tiktok, youtube. Boshqa har qanday maydon &quot;Nima so&apos;radi&quot;ga yoziladi.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <form action={setInboxAssignee} className="flex items-center gap-2">
              <span className="text-slate-600">Lidlar kimga:</span>
              <select name="default_assignee" defaultValue={inbox.default_assignee ?? ""} className="input py-1 text-sm">
                <option value="">Hech kimga (hamma ko&apos;radi)</option>
                {people.map((m) => (
                  <option key={m.id} value={m.id}>{m.full_name}</option>
                ))}
              </select>
              <button className="btn-ghost text-sm">Saqlash</button>
            </form>
            <span className="text-slate-500">· {inbox.leads_count} ta lid keldi</span>
            <form action={resetInboxToken} className="ml-auto">
              <button className="btn-ghost text-xs text-slate-500">Havolani yangilash</button>
            </form>
          </div>
        </section>
      )}

      <section className="card space-y-4">
        <div>
          <h2 className="text-lg font-semibold">Facebook / Instagram lid formalari</h2>
          <p className="text-sm text-slate-600">
            Reklamadagi forma to&apos;ldirilishi bilan mijoz &quot;Lidlar&quot;ga tushadi va mas&apos;ulga Telegram&apos;da xabar boradi.
          </p>
        </div>

        {msg && (
          <p className={`rounded-lg p-3 text-sm ${msg.ok ? "bg-emerald-50 text-emerald-800" : "bg-rose-50 text-rose-800"}`}>
            {msg.text}
          </p>
        )}

        {/* 1-qadam: Facebook akkaunt */}
        {!conn ? (
          <div className="flex flex-wrap items-center gap-3 rounded-lg border border-slate-200 p-4">
            <span className="grid h-10 w-10 place-items-center rounded-lg bg-[#1877F2] text-xl font-bold text-white">f</span>
            <div className="min-w-0 flex-1">
              <p className="font-medium">Facebook akkauntni ulang</p>
              <p className="text-sm text-slate-500">Reklama sahifangiz boshqaruvchisi bo&apos;lgan akkaunt bilan kiring.</p>
            </div>
            {metaLoginEnabled() ? (
              <a href="/api/meta/connect" className="btn bg-[#1877F2] hover:bg-[#166FE5]">Facebook bilan ulash</a>
            ) : (
              <span className="text-sm text-amber-700">META_APP_ID va META_APP_SECRET kerak</span>
            )}
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-3 rounded-lg border border-slate-200 p-3 text-sm">
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-[#1877F2] font-bold text-white">f</span>
            <span className="flex-1">
              Ulangan: <b>{conn.fb_user_name}</b>
            </span>
            <a href="/api/meta/connect" className="btn-ghost text-sm">Qayta kirish</a>
            <form action={disconnectFacebook}>
              <button className="btn-ghost text-sm text-rose-700">Uzish</button>
            </form>
          </div>
        )}

        {fbError && (
          <p className="rounded-lg bg-rose-50 p-3 text-sm text-rose-800">
            Facebook sahifalarni bermadi: {fbError}. &quot;Qayta kirish&quot;ni bosing.
          </p>
        )}

        {/* 2-qadam: sahifa tanlash */}
        {conn && !chosen && fbPages.length > 0 && (
          <div className="space-y-2">
            <p className="label">Sahifani tanlang</p>
            <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
              {fbPages.map((p) => {
                const linked = byPageId.get(p.id);
                return (
                  <li key={p.id} className="flex items-center gap-3 p-3 text-sm">
                    {p.picture ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={p.picture} alt="" className="h-9 w-9 rounded-full" />
                    ) : (
                      <span className="h-9 w-9 rounded-full bg-slate-200" />
                    )}
                    <span className="flex-1 font-medium">{p.name}</span>
                    {linked && <span className="text-xs text-emerald-700">✓ ulangan</span>}
                    <Link href={`/integratsiyalar?page=${p.id}`} className="btn-ghost text-sm">
                      {linked ? "Formalar" : "Tanlash"}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
        {conn && !fbError && fbPages.length === 0 && (
          <p className="text-sm text-slate-500">
            Bu akkauntda sahifa topilmadi. Kirishda sahifalarga ruxsat berganingizni tekshiring.
          </p>
        )}

        {/* 3-qadam: formalar */}
        {chosen && (
          <div className="space-y-3 rounded-lg border border-slate-200 p-4">
            <p className="font-medium">{chosen.name}</p>
            {formsError ? (
              <p className="rounded-lg bg-rose-50 p-3 text-sm text-rose-800">Formalarni olib bo&apos;lmadi: {formsError}</p>
            ) : (
              <FbPageConnectForm
                pageId={chosen.id}
                forms={forms}
                members={people}
                selected={byPageId.get(chosen.id)?.form_ids ?? []}
                assignee={byPageId.get(chosen.id)?.default_assignee ?? null}
              />
            )}
          </div>
        )}

        {/* Ulangan sahifalar */}
        {rows.length > 0 && !chosen && (
          <div className="space-y-2 border-t border-slate-100 pt-4">
            <p className="label">Ulangan sahifalar</p>
            <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
              {rows.map((p) => (
                <li key={p.id} className="space-y-2 p-3 text-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`h-2 w-2 rounded-full ${p.is_active ? "bg-emerald-500" : "bg-slate-300"}`} />
                    <span className="font-medium">{p.page_name ?? p.page_id}</span>
                    <span className="text-slate-500">
                      · {p.form_ids?.length ? `${p.form_ids.length} ta forma` : "barcha formalar"} · {p.leads_count} ta lid
                    </span>
                    {p.last_lead_at && (
                      <span className="text-slate-500">
                        · oxirgisi {formatDateTimeFull(p.last_lead_at)}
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
          </div>
        )}
      </section>

      {/* Zaxira: tokenni qo'lda kiritish */}
      <details className="card text-sm" open={sp.qolda === "1"}>
        <summary className="cursor-pointer font-medium text-slate-700">Qo&apos;lda ulash (token orqali)</summary>
        <div className="mt-4 space-y-4">
          <div className="space-y-1 rounded-lg bg-slate-50 p-3">
            <p>Callback URL: <code className="break-all">{webhookUrl}</code></p>
            {META_VERIFY_TOKEN && <p>Verify token: <code className="break-all">{META_VERIFY_TOKEN}</code></p>}
            <p>Obyekt: <b>Page</b>, maydon: <b>leadgen</b></p>
          </div>
          <MetaConnectForm members={people} disabled={!metaEnabled()} />
        </div>
      </details>
    </div>
  );
}
