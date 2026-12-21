import "server-only";
import { after } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { deploymentGuard } from "@/lib/deploy-guard";

const TOKEN = process.env.TELEGRAM_BOT_TOKEN;
export const BOT_USERNAME = process.env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME ?? "";

export function telegramEnabled(): boolean {
  return !!TOKEN;
}

type SendResult = { ok: boolean; error?: string; blocked?: boolean };

export async function sendMessage(
  chatId: number | string,
  text: string,
  extra: Record<string, unknown> = {},
): Promise<SendResult> {
  if (!TOKEN) return { ok: false, error: "TELEGRAM_BOT_TOKEN yo'q" };
  // P0-04: preview/dev/test muhitdan real Telegram xabari chiqmaydi
  if (!deploymentGuard(process.env).externalActionsAllowed) return { ok: false, error: "EXTERNAL_BLOCKED_NON_PRODUCTION", blocked: true };
  try {
    const res = await fetch(`https://api.telegram.org/bot${TOKEN}/sendMessage`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text, parse_mode: "HTML", disable_web_page_preview: true, ...extra }),
      cache: "no-store",
    });
    const body = (await res.json().catch(() => ({}))) as { ok?: boolean; description?: string };
    if (body.ok) return { ok: true };
    // 403: foydalanuvchi botni bloklagan — qayta urinish foydasiz
    return { ok: false, error: body.description ?? `HTTP ${res.status}`, blocked: res.status === 403 };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "tarmoq xatosi" };
  }
}

/** Navbatdagi xabarlarni yuborish. Bir martada 50 tagacha; nechta yuborilganini qaytaradi. */
export async function dispatchPending(maxRounds = 4): Promise<number> {
  if (!TOKEN || !deploymentGuard(process.env).externalActionsAllowed) return 0;
  const admin = createAdminClient();
  let sent = 0;
  for (let round = 0; round < maxRounds; round++) {
    const { data: batch, error } = await admin.rpc("claim_notifications", { p_limit: 50 });
    if (error || !batch?.length) break;
    for (const n of batch as { id: number; chat_id: number; text: string }[]) {
      const r = await sendMessage(n.chat_id, n.text);
      await admin.rpc("finish_notification", {
        p_id: n.id,
        p_ok: r.ok,
        p_error: r.ok ? null : r.blocked ? `blocked: ${r.error}` : r.error,
      });
      if (r.ok) sent++;
      // Telegram cheklovi: bir chatga sekundiga ~1, umuman ~30 xabar
      await new Promise((ok) => setTimeout(ok, 40));
    }
    if (batch.length < 50) break;
  }
  return sent;
}

/**
 * Server action ichidan chaqiriladi: javob foydalanuvchiga ketgandan keyin
 * navbatdagi xabarlarni yuboradi (foydalanuvchi kutmaydi).
 */
export function kickDispatch(): void {
  if (!TOKEN) return;
  after(async () => {
    try {
      await dispatchPending(1);
    } catch {
      // Navbatda qoladi — keyingi urinishda yoki cron'da yuboriladi
    }
  });
}

export function deepLink(code: string, kind: "c" | "m"): string | null {
  return BOT_USERNAME ? `https://t.me/${BOT_USERNAME}?start=${kind}_${code}` : null;
}
