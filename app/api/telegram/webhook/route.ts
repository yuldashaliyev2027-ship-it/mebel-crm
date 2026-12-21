import { NextResponse, type NextRequest } from "next/server";
import { tryCreateAdminClient } from "@/lib/supabase/admin";
import { sendMessage } from "@/lib/telegram";
import { handleAgencyCommand, isAgencyCommand } from "@/lib/agency/telegram-admin";

const ORDERS_BUTTON = "📦 Buyurtmalarim";
const customerKeyboard = { reply_markup: { keyboard: [[{ text: ORDERS_BUTTON }]], resize_keyboard: true } };

type Update = {
  update_id?: number;
  message?: { chat: { id: number; type: string }; text?: string; from?: { first_name?: string } };
};

/**
 * Telegram webhook. Telegram har so'rovda X-Telegram-Bot-Api-Secret-Token yuboradi —
 * u TELEGRAM_WEBHOOK_SECRET bilan mos kelmasa, so'rov rad etiladi.
 */
export async function POST(req: NextRequest) {
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (!secret || req.headers.get("x-telegram-bot-api-secret-token") !== secret) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }

  const update = (await req.json().catch(() => ({}))) as Update;
  const msg = update.message;
  if (!msg || msg.chat.type !== "private" || !msg.text) return NextResponse.json({ ok: true });

  const chat = msg.chat.id;
  const text = msg.text.trim();
  const a = tryCreateAdminClient();
  if (!a.ok) {
    // 200 qaytaramiz: aks holda Telegram xabarni cheksiz qayta yuboradi. Kalit qiymati hech qayerga chiqmaydi.
    console.error(a.code);
    return NextResponse.json({ ok: false, code: a.code });
  }
  const admin = a.client;

  try {
    // AI agentlik buyruqlari (faqat rahbariyat). /start <kod> — ulash, bu yerga tushmaydi.
    if (isAgencyCommand(text) && !(text.startsWith("/start") && text.split(/\s+/)[1])) {
      if (await handleAgencyCommand(admin, chat, text, update.update_id)) return NextResponse.json({ ok: true });
    }

    if (text.startsWith("/start")) {
      const code = text.split(/\s+/)[1] ?? "";
      if (!code) {
        await sendMessage(
          chat,
          "Assalomu alaykum! Botga ulanish uchun sotuvchi yuborgan maxsus havolani oching.",
        );
        return NextResponse.json({ ok: true });
      }
      const { data } = await admin.rpc("telegram_link", { p_code: code.slice(0, 40), p_chat: chat });
      const linked = data as { kind: "member" | "customer"; name: string; company: string } | null;
      if (!linked) {
        await sendMessage(chat, "Havola noto'g'ri yoki eskirgan. Sotuvchidan yangisini so'rang.");
      } else if (linked.kind === "customer") {
        await sendMessage(
          chat,
          `Assalomu alaykum, <b>${esc(linked.name)}</b>! Siz <b>${esc(linked.company)}</b> buyurtmalaringiz bo'yicha xabarlarni shu yerda olasiz: ishlab chiqarish bosqichi, tayyor bo'lgani, yetkazish va to'lovlar.`,
          customerKeyboard,
        );
        await replyStatus(chat);
      } else {
        await sendMessage(
          chat,
          `✅ <b>${esc(linked.name)}</b>, siz <b>${esc(linked.company)}</b> xodimi sifatida ulandingiz. Yangi lidlar, yetkazishlar va ertalabki xulosa shu yerga keladi.`,
        );
      }
      return NextResponse.json({ ok: true });
    }

    if (text === ORDERS_BUTTON || text === "/buyurtmalar") {
      await replyStatus(chat);
      return NextResponse.json({ ok: true });
    }

    await sendMessage(chat, `Buyurtmalaringiz holatini ko'rish uchun "${ORDERS_BUTTON}" tugmasini bosing.`, customerKeyboard);
  } catch {
    // Telegram qayta yubormasligi uchun baribir 200
  }
  return NextResponse.json({ ok: true });

  async function replyStatus(chatId: number) {
    const { data } = await admin.rpc("telegram_customer_status", { p_chat: chatId });
    await sendMessage(chatId, (data as string | null) ?? "Hozircha faol buyurtmangiz yo'q.", customerKeyboard);
  }
}

function esc(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
