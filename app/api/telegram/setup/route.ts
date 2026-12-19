import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/lib/session";

/**
 * Telegram webhook'ni bir bosishda ulash (Profil sahifasidagi tugma).
 * Faqat kompaniya egasi. Manzil — joriy sayt domeni, maxfiy kalit — TELEGRAM_WEBHOOK_SECRET.
 */
export async function POST(req: NextRequest) {
  const { member } = await getSession();
  if (member.role !== "owner") return NextResponse.json({ ok: false, error: "Faqat egasi" }, { status: 403 });

  const token = process.env.TELEGRAM_BOT_TOKEN;
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (!token || !secret) {
    return NextResponse.redirect(new URL("/profil?tg=sozlanmagan", req.url), { status: 303 });
  }

  const url = `${req.nextUrl.origin}/api/telegram/webhook`;
  const res = await fetch(`https://api.telegram.org/bot${token}/setWebhook`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ url, secret_token: secret, allowed_updates: ["message"], drop_pending_updates: true }),
    cache: "no-store",
  });
  const body = (await res.json().catch(() => ({}))) as { ok?: boolean };
  return NextResponse.redirect(new URL(`/profil?tg=${body.ok ? "ulandi" : "xato"}`, req.url), { status: 303 });
}
