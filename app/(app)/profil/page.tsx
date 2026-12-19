import { createClient } from "@/lib/supabase/server";
import { getSession } from "@/lib/session";
import { ROLE_LABELS } from "@/lib/permissions";
import { deepLink, telegramEnabled } from "@/lib/telegram";

const TG_MSG: Record<string, { text: string; ok: boolean }> = {
  ulandi: { text: "Bot ulandi — endi xabarlar keladi.", ok: true },
  xato: { text: "Telegram rad etdi. Bot tokenini tekshiring.", ok: false },
  sozlanmagan: { text: "Vercel'da TELEGRAM_BOT_TOKEN va TELEGRAM_WEBHOOK_SECRET kiritilmagan.", ok: false },
};

export default async function ProfilePage({ searchParams }: { searchParams: Promise<{ tg?: string }> }) {
  const { member, email, company } = await getSession();
  const { tg } = await searchParams;
  const tgMsg = tg ? TG_MSG[tg] : undefined;
  const supabase = await createClient();
  const { data: me } = await supabase
    .from("members")
    .select("telegram_chat_id, telegram_link_code")
    .eq("id", member.id)
    .single();

  const link = me ? deepLink(me.telegram_link_code, "m") : null;

  return (
    <div className="max-w-xl space-y-4">
      <h1 className="text-2xl font-bold">Profil</h1>
      <section className="card space-y-1 text-sm">
        <p className="text-lg font-semibold">{member.full_name}</p>
        <p className="text-slate-600">{ROLE_LABELS[member.role]} · {company.name}</p>
        <p className="text-slate-600">{email}</p>
      </section>

      <section className="card space-y-3">
        <h2 className="font-semibold">Telegram bildirishnomalari</h2>
        {me?.telegram_chat_id ? (
          <p className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">
            ✓ Telegram ulangan. Yangi lidlar, yetkazishlar va ertalabki xulosa shu yerga keladi.
          </p>
        ) : link ? (
          <>
            <p className="text-sm text-slate-600">
              Tugmani bosing — Telegram ochiladi, &quot;Start&quot;ni bosing. Shundan keyin yangi lid, tayyor buyurtma va
              yetkazishlar haqida xabar keladi, har kuni 9:00 da xulosa.
            </p>
            <a href={link} target="_blank" rel="noopener noreferrer" className="btn">Telegram&apos;ga ulash</a>
            <p className="text-xs text-slate-500">Bu havola faqat siz uchun — boshqalarga bermang.</p>
          </>
        ) : (
          <p className="text-sm text-slate-500">Telegram bot hali sozlanmagan.</p>
        )}
      </section>

      {member.role === "owner" && (
        <section className="card space-y-3">
          <h2 className="font-semibold">Botni saytga ulash (bir marta)</h2>
          <p className="text-sm text-slate-600">
            Vercel&apos;da bot tokeni kiritilgach, shu tugmani bosing — Telegram xabarlarni shu saytga yuboradigan bo&apos;ladi.
            Domen o&apos;zgarsa, qayta bosing.
          </p>
          {tgMsg && (
            <p className={`rounded-lg p-3 text-sm ${tgMsg.ok ? "bg-emerald-50 text-emerald-800" : "bg-rose-50 text-rose-800"}`}>
              {tgMsg.text}
            </p>
          )}
          <form action="/api/telegram/setup" method="post">
            <button className="btn" disabled={!telegramEnabled()}>Webhook&apos;ni ulash</button>
          </form>
          {!telegramEnabled() && <p className="text-xs text-slate-500">Avval TELEGRAM_BOT_TOKEN kiriting.</p>}
        </section>
      )}
    </div>
  );
}
