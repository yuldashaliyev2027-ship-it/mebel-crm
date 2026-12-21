import Link from "next/link";
import { requirePerm } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { tryCreateAdminClient } from "@/lib/supabase/admin";
import { formatPhone } from "@/lib/leads";
import { telegramEnabled } from "@/lib/telegram";
import { categoriesOf, lostReasonsOf, type CompanySettings } from "@/lib/settings";
import { CompanyForm, ListsForm, SalesForm } from "./Forms";
import { formatDate } from "@/lib/format";

const SECTIONS = [
  { id: "kompaniya", label: "Kompaniya" },
  { id: "savdo", label: "Savdo" },
  { id: "royxatlar", label: "Ro'yxatlar" },
  { id: "jamoa", label: "Jamoa" },
  { id: "ulanishlar", label: "Ulanishlar" },
  { id: "tarif", label: "Tarif" },
  { id: "hisob", label: "Hisobim" },
];

function Section({ id, title, desc, children }: { id: string; title: string; desc?: string; children: React.ReactNode }) {
  return (
    <section id={id} className="card scroll-mt-20 space-y-4">
      <div>
        <h2 className="text-lg font-semibold">{title}</h2>
        {desc && <p className="text-sm text-slate-500">{desc}</p>}
      </div>
      {children}
    </section>
  );
}

function Row({ title, sub, ok, href, action }: { title: string; sub: string; ok: boolean; href: string; action: string }) {
  return (
    <li className="flex flex-wrap items-center gap-3 p-3">
      <span className={`h-2.5 w-2.5 rounded-full ${ok ? "bg-emerald-500" : "bg-slate-300"}`} />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium">{title}</p>
        <p className="text-xs text-slate-500">{sub}</p>
      </div>
      <Link href={href} className="btn-ghost py-1 text-sm">{action}</Link>
    </li>
  );
}

export default async function SettingsPage() {
  const { company, member, email } = await requirePerm("team.manage");
  const supabase = await createClient();
  const adm = tryCreateAdminClient(); // P1-05: kalit yo'q bo'lsa sahifa ochiladi, admin ma'lumotlari bo'sh
  const none = Promise.resolve({ data: null, count: 0 });
  const readOnly = member.role !== "owner";

  const [{ data: c }, { count: members }, { data: me }, { data: inbox }, { count: pages }] = await Promise.all([
    supabase.from("companies").select("name, phone, address, order_prefix, monthly_target, settings, plan, trial_ends_at, created_at").eq("id", company.id).single(),
    supabase.from("members").select("id", { count: "exact", head: true }).eq("company_id", company.id).eq("is_active", true),
    supabase.from("members").select("telegram_chat_id").eq("id", member.id).single(),
    adm.ok ? adm.client.from("lead_inbox").select("leads_count").eq("company_id", company.id).maybeSingle() : none,
    adm.ok ? adm.client.from("meta_pages").select("id", { count: "exact", head: true }).eq("company_id", company.id).eq("is_active", true) : none,
  ]);
  if (!c) return null;

  const s = (c.settings ?? {}) as CompanySettings;
  const trialLeft = Math.ceil((new Date(c.trial_ends_at).getTime() - Date.now()) / 86_400_000);
  const botOk = telegramEnabled();

  return (
    <div className="mx-auto max-w-5xl">
      <h1 className="mb-1 text-2xl font-bold">Sozlamalar</h1>
      <p className="mb-4 text-sm text-slate-500">
        {readOnly ? "Ko'rish rejimi — o'zgartirish faqat kompaniya egasida." : "Kompaniya bo'yicha umumiy sozlamalar."}
      </p>
      {!adm.ok && (
        <p className="mb-4 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900" data-admin-missing>
          Server admin kaliti sozlanmagan: lid havolasi va Meta sahifalari soni ko&apos;rsatilmaydi. Qolgan sozlamalar ishlaydi.
        </p>
      )}

      <div className="grid gap-6 md:grid-cols-[180px_1fr]">
        <nav className="hidden md:block">
          <ul className="sticky top-6 space-y-1 text-sm">
            {SECTIONS.map((x) => (
              <li key={x.id}>
                <a href={`#${x.id}`} className="block rounded-lg px-3 py-2 text-slate-600 hover:bg-white hover:text-slate-900">{x.label}</a>
              </li>
            ))}
          </ul>
        </nav>

        <div className="min-w-0 space-y-4">
          <nav className="-mx-1 flex gap-2 overflow-x-auto pb-1 md:hidden">
            {SECTIONS.map((x) => (
              <a key={x.id} href={`#${x.id}`} className="shrink-0 rounded-full border border-slate-300 bg-white px-3 py-1 text-xs">{x.label}</a>
            ))}
          </nav>

          <Section id="kompaniya" title="Kompaniya" desc="Mijozlarga yuboriladigan xabarlarda va hujjatlarda ko'rinadi.">
            <CompanyForm readOnly={readOnly} v={{ name: c.name, phone: c.phone ? formatPhone(c.phone) : "", address: c.address ?? "" }} />
          </Section>

          <Section id="savdo" title="Savdo">
            <SalesForm readOnly={readOnly} v={{ prefix: c.order_prefix, target: c.monthly_target }} />
          </Section>

          <Section id="royxatlar" title="Ro'yxatlar" desc="Biznesingizga moslang — standart ro'yxatni o'zgartirishingiz mumkin.">
            <ListsForm readOnly={readOnly} v={{ categories: categoriesOf(s), reasons: lostReasonsOf(s) }} />
          </Section>

          <Section id="jamoa" title="Jamoa">
            <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
              <Row title={`${members ?? 0} ta faol xodim`} sub="Rollar, ruxsatlar, yangi xodim qo'shish" ok href="/jamoa" action="Boshqarish" />
              <Row title="Harakatlar jurnali" sub="Kim, qachon, nimani o'zgartirgani" ok href="/jurnal" action="Ochish" />
            </ul>
          </Section>

          <Section id="ulanishlar" title="Ulanishlar">
            <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
              <Row
                title="Telegram bot"
                sub={botOk ? (me?.telegram_chat_id ? "Bot sozlangan, siz ulangansiz" : "Bot sozlangan — Profil'dan o'zingizni ulang") : "Bot hali sozlanmagan (BotFather tokeni kerak)"}
                ok={botOk && !!me?.telegram_chat_id} href="/profil" action={botOk ? "Profil" : "Ko'rish"}
              />
              <Row
                title="Facebook / Instagram lid formalari"
                sub={pages ? `${pages} ta sahifa ulangan` : "To'g'ridan-to'g'ri ulanmagan"}
                ok={!!pages} href="/integratsiyalar" action="Sozlash"
              />
              <Row
                title="Lid qabul qiluvchi havola"
                sub={inbox ? `Yuboraman, Make, sayt formalari · ${inbox.leads_count} ta lid keldi` : "Yuboraman, Make, sayt formalari uchun"}
                ok={!!inbox?.leads_count} href="/integratsiyalar" action="Havola"
              />
            </ul>
          </Section>

          <Section id="tarif" title="Tarif">
            <div className="flex flex-wrap items-center gap-4 rounded-lg bg-slate-50 p-4">
              <div className="flex-1">
                <p className="text-sm font-semibold">
                  {c.plan === "trial" ? "Bepul sinov" : c.plan === "active" ? "Faol tarif" : c.plan}
                </p>
                <p className="text-xs text-slate-500">
                  {c.plan === "trial"
                    ? trialLeft > 0 ? `Tugashiga ${trialLeft} kun qoldi` : "Sinov muddati tugagan"
                    : `Kompaniya ${formatDate(c.created_at)} dan beri`}
                </p>
              </div>
              <span className="rounded-full bg-white px-3 py-1 text-xs text-slate-600 ring-1 ring-slate-200">Tarif tanlash tez orada</span>
            </div>
          </Section>

          <Section id="hisob" title="Hisobim">
            <div className="space-y-1 text-sm">
              <p><span className="text-slate-500">Ism:</span> {member.full_name}</p>
              <p><span className="text-slate-500">Email:</span> {email}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link href="/profil" className="btn-ghost">Profil</Link>
              <Link href="/parol" className="btn-ghost">Parolni o&apos;zgartirish</Link>
              <form action="/chiqish" method="post">
                <button className="btn-ghost text-rose-700">Chiqish</button>
              </form>
            </div>
          </Section>
        </div>
      </div>
    </div>
  );
}
