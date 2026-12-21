import { NextResponse, type NextRequest } from "next/server";
import { tryCreateAdminClient } from "@/lib/supabase/admin";
import { dispatchPending } from "@/lib/telegram";
import { publishAgencyReports } from "@/lib/agency/reports";
import { processQueue } from "@/lib/agency/runner";

export const maxDuration = 60;

/**
 * Har kuni 09:00 (Toshkent) — vercel.json'dagi cron chaqiradi.
 * Vercel o'zi "Authorization: Bearer <CRON_SECRET>" yuboradi.
 */
export async function GET(req: NextRequest) {
  if (!process.env.CRON_SECRET || req.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }
  const a = tryCreateAdminClient();
  if (!a.ok) return NextResponse.json({ ok: false, code: a.code, error: a.message }, { status: 503 });
  const admin = a.client;
  const { data: queued, error } = await admin.rpc("queue_daily_digest");
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  // AI agentlik: 09:00 Morning Brief + navbat. Xato bo'lsa ham CRM xulosasi yuboriladi.
  let agency: unknown = null;
  try {
    agency = { queue: await processQueue(admin, { limit: 10, deadlineMs: 35_000 }), morning: await publishAgencyReports(admin, "morning") };
  } catch (e) {
    agency = { error: e instanceof Error ? e.message : String(e) };
  }
  const sent = await dispatchPending(10);
  return NextResponse.json({ ok: true, queued, sent, agency });
}
