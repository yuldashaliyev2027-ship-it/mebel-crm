import { NextResponse, type NextRequest } from "next/server";
import { tryCreateAdminClient } from "@/lib/supabase/admin";
import { dispatchPending } from "@/lib/telegram";
import { processQueue } from "@/lib/agency/runner";
import { publishAgencyReports, type ReportKind } from "@/lib/agency/reports";
import { tashkentDate } from "@/lib/agency/ids";

export const maxDuration = 60;

/**
 * AI agentlik cron'i. Himoya: Authorization: Bearer <CRON_SECRET>.
 *   ?kind=evening (standart, 18:00 Toshkent — vercel.json): kunlik + yakshanba haftalik + 1–3-kun oylik
 *   ?kind=morning — 09:00 Morning Brief (kunlik cron ichidan ham chaqiriladi)
 *   ?kind=queue   — faqat navbat (tashqi cron, masalan cron-job.org har 5 daqiqa)
 * Hisobotlar (kompaniya, tur, davr) bo'yicha noyob — qayta chaqirilsa ikki marta yuborilmaydi.
 */
export async function GET(req: NextRequest) {
  if (!process.env.CRON_SECRET || req.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }
  const kind = req.nextUrl.searchParams.get("kind") ?? "evening";
  const a = tryCreateAdminClient();
  if (!a.ok) return NextResponse.json({ ok: false, code: a.code, error: a.message }, { status: 503 });
  const admin = a.client;
  const out: Record<string, unknown> = { kind };
  try {
    out.queue = await processQueue(admin, { limit: 10, deadlineMs: 35_000 });
    const today = tashkentDate();
    const kinds: ReportKind[] = [];
    if (kind === "morning") kinds.push("morning");
    if (kind === "evening") {
      kinds.push("daily");
      if (new Date(today + "T00:00:00Z").getUTCDay() === 0) kinds.push("weekly");
      if (Number(today.slice(8, 10)) <= 3) kinds.push("monthly");
    }
    const created: Record<string, number> = {};
    for (const k of kinds) created[k] = await publishAgencyReports(admin, k, today);
    out.reports = created;
    out.sent = await dispatchPending(4);
    return NextResponse.json({ ok: true, ...out });
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : String(e), ...out }, { status: 500 });
  }
}
