import { after, NextResponse, type NextRequest } from "next/server";
import { tryCreateAdminClient } from "@/lib/supabase/admin";
import { META_VERIFY_TOKEN, fetchLead, verifySignature } from "@/lib/meta";
import { dispatchPending } from "@/lib/telegram";

export const maxDuration = 60;

/** Meta ilovasida webhook ulanayotganda bir marta tekshiradi */
export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  if (q.get("hub.mode") === "subscribe" && META_VERIFY_TOKEN && q.get("hub.verify_token") === META_VERIFY_TOKEN) {
    return new NextResponse(q.get("hub.challenge") ?? "", { status: 200 });
  }
  return new NextResponse("Forbidden", { status: 403 });
}

type LeadgenChange = { field: string; value?: { page_id?: string; leadgen_id?: string; form_id?: string } };
type Payload = { object?: string; entry?: { id: string; changes?: LeadgenChange[] }[] };

/** Lid formasi to'ldirilganda Meta shu yerga xabar yuboradi */
export async function POST(req: NextRequest) {
  const raw = await req.text();
  if (!verifySignature(raw, req.headers.get("x-hub-signature-256"))) {
    return new NextResponse("Bad signature", { status: 401 });
  }

  let payload: Payload;
  try {
    payload = JSON.parse(raw) as Payload;
  } catch {
    return NextResponse.json({ ok: true });
  }

  const jobs: Job[] = [];
  for (const entry of payload.entry ?? []) {
    for (const ch of entry.changes ?? []) {
      if (ch.field !== "leadgen" || !ch.value?.leadgen_id) continue;
      jobs.push({ pageId: ch.value.page_id ?? entry.id, leadgenId: ch.value.leadgen_id, formId: ch.value.form_id });
    }
  }

  // Meta tez javob kutadi — ishni javobdan keyin bajaramiz
  if (jobs.length) after(() => processLeads(jobs));
  return NextResponse.json({ ok: true });
}

type Job = { pageId: string; leadgenId: string; formId?: string };

async function processLeads(jobs: Job[]) {
  const adm = tryCreateAdminClient();
  if (!adm.ok) return NextResponse.json({ ok: false, code: adm.code }, { status: 503 }); // P1-05: kalit yo'q — 500 emas
  const admin = adm.client;
  let added = 0;
  for (const { pageId, leadgenId, formId } of jobs) {
    const { data: page } = await admin
      .from("meta_pages")
      .select("id, access_token, form_ids")
      .eq("page_id", pageId)
      .eq("is_active", true)
      .maybeSingle();
    if (!page) continue;
    const only = (page.form_ids as string[] | null) ?? [];
    if (only.length && formId && !only.includes(formId)) continue;

    try {
      const lead = await fetchLead(leadgenId, page.access_token as string);
      const { error } = await admin.rpc("meta_ingest_lead", {
        p_page_id: pageId,
        p_leadgen_id: leadgenId,
        p_full_name: lead.fullName,
        p_phone: lead.phone,
        p_interest: lead.interest,
        p_platform: lead.platform,
      });
      if (error) throw new Error(error.message);
      added++;
    } catch (e) {
      await admin
        .from("meta_pages")
        .update({ last_error: `${new Date().toISOString()}: ${(e as Error).message}`.slice(0, 500) })
        .eq("id", page.id);
    }
  }
  if (added) await dispatchPending(2).catch(() => 0);
}
