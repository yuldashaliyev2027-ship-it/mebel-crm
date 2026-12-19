import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { dispatchPending } from "@/lib/telegram";

export const maxDuration = 60;

/**
 * Har kuni 09:00 (Toshkent) — vercel.json'dagi cron chaqiradi.
 * Vercel o'zi "Authorization: Bearer <CRON_SECRET>" yuboradi.
 */
export async function GET(req: NextRequest) {
  if (!process.env.CRON_SECRET || req.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }
  const admin = createAdminClient();
  const { data: queued, error } = await admin.rpc("queue_daily_digest");
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  const sent = await dispatchPending(10);
  return NextResponse.json({ ok: true, queued, sent });
}
