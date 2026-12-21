import { requirePerm } from "@/lib/session";
import { llmStatus } from "@/lib/agency/llm";
import { sheetsStatus } from "@/lib/agency/sheets";
import { AgencyHeader, card } from "../_ui";

export const dynamic = "force-dynamic";

type Row = { name: string; state: "on" | "off" | "partial"; note: string; boss?: string };

export default async function Integrations() {
  await requirePerm("team.manage");
  const llm = llmStatus();
  const sh = sheetsStatus();
  const tg = !!process.env.TELEGRAM_BOT_TOKEN;
  const cron = !!process.env.CRON_SECRET;
  const rows: Row[] = [
    { name: "CRM (Supabase) — lidlar, buyurtmalar, to'lovlar", state: "on", note: "Analyst AI va hisobotlar shu haqiqiy ma'lumotdan hisoblaydi." },
    { name: "Telegram bot (admin buyruqlar)", state: tg ? "on" : "off", note: tg ? "/agents /task /kpi /report /approve /stop va boshqalar." : "TELEGRAM_BOT_TOKEN yo'q.", boss: tg ? undefined : "Bot tokenini Vercel env'ga qo'shish" },
    { name: "Avtomatik hisobotlar (cron)", state: cron ? "on" : "off", note: "09:00 va 18:00 Toshkent.", boss: cron ? undefined : "CRON_SECRET qo'shish" },
    { name: "Claude LLM (matn yozuvchi agentlar)", state: llm.ready ? "on" : llm.hasKey ? "partial" : "off", note: llm.ready ? `${llm.model}, oylik chegara $${llm.monthlyUsd}` : "O'chiq. Pullik — faqat Boss ruxsati bilan yoqiladi. Hozir agentlar prompt paketi beradi.", boss: llm.ready ? undefined : "ANTHROPIC_API_KEY + AI_LLM_ENABLED=true + AI_LLM_MONTHLY_USD (oylik chegara)" },
    { name: "Google Sheets (IBRAT MARKETING OS) — o'qish", state: sh.configured ? "on" : "off", note: "Faqat o'qish huquqi (spreadsheets.readonly). Yozish faqat *_TEST_ONLY varaqlariga ruxsat etilgan.", boss: sh.configured ? undefined : "Service account yaratib, jadvalni unga ulashish; GOOGLE_SERVICE_ACCOUNT_JSON, IBRAT_SHEET_ID" },
    { name: "Meta Ads (Facebook/Instagram)", state: "off", note: "Ulanmagan. Reklama xarajati, CPL, ROAS shuning uchun 'Ulanmagan' deb ko'rsatiladi.", boss: "Meta Business akkaunt va reklama hisobiga ruxsat" },
    { name: "Google Ads", state: "off", note: "Ulanmagan.", boss: "Google Ads akkaunt ruxsati" },
    { name: "GA4 / Search Console", state: "off", note: "Ulanmagan. SEO agenti faqat reja va tavsiyalar beradi.", boss: "Sayt va GA4/GSC mulk ruxsati" },
    { name: "Instagram / Telegram kanalga avto-nashr", state: "off", note: "Ataylab yoqilmagan. Har bir nashr — Boss tasdig'i bilan tashqi amal." },
  ];
  const badge = { on: "bg-emerald-100 text-emerald-800", off: "bg-stone-200 text-stone-700", partial: "bg-amber-100 text-amber-800" } as const;
  const label = { on: "Ulangan", off: "Ulanmagan", partial: "Qisman" } as const;

  return (
    <div className="mx-auto max-w-4xl">
      <AgencyHeader active="/agentlik/integratsiyalar" title="Integratsiyalar holati" sub="Ulanmagan narsa ulangandek ko'rsatilmaydi" />
      <div className={card + " !p-0"}>
        <ul className="divide-y divide-stone-100">
          {rows.map((r) => (
            <li key={r.name} className="flex flex-wrap items-start justify-between gap-3 p-4">
              <div className="min-w-0 flex-1">
                <div className="font-semibold">{r.name}</div>
                <div className="text-sm text-stone-600">{r.note}</div>
                {r.boss && <div className="mt-1 text-xs text-orange-800">🔐 Boss: {r.boss}</div>}
              </div>
              <span className={`rounded-md px-2 py-0.5 text-xs font-semibold ${badge[r.state]}`}>{label[r.state]}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
