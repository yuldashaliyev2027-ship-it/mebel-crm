import { NextResponse, type NextRequest } from "next/server";
import { dispatchPending } from "@/lib/telegram";

export const maxDuration = 60;

/**
 * Navbatda qolib ketgan xabarlarni yuborish. Odatda xabarlar darhol ketadi;
 * bu manzilni tashqi cron (masalan, cron-job.org, har 5 daqiqada) chaqirsa — kafolat.
 * Sarlavha: Authorization: Bearer <CRON_SECRET>
 */
export async function GET(req: NextRequest) {
  if (!process.env.CRON_SECRET || req.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }
  const sent = await dispatchPending(10);
  return NextResponse.json({ ok: true, sent });
}
