import { NextResponse, type NextRequest } from "next/server";
import { tryCreateAdminClient } from "@/lib/supabase/admin";
import { normalizePhone } from "@/lib/leads";
import { dispatchPending } from "@/lib/telegram";
import { checkLeadLimit, clientIp, isHoneypot } from "@/lib/lead-limit";
import { leadLimitHit } from "@/lib/lead-limit-db";

/**
 * Universal lid qabul qiluvchi: Make.com, Albato, Zapier, sayt formasi.
 * POST JSON yoki form: { name, phone, source, ... } — qolgan maydonlar izohga yoziladi.
 */
const NAME = ["name", "full_name", "fullname", "ism", "fio", "ism_familiya", "client_name", "contact_name"];
const FIRST = ["first_name", "firstname"];
const LAST = ["last_name", "lastname"];
const PHONE = ["phone", "phone_number", "telefon", "tel", "mobile", "raqam"];
const SOURCE = ["source", "manba", "platform"];
const EXTERNAL = ["id", "lead_id", "leadgen_id", "external_id"];
const BUDGET = ["budget", "byudjet", "amount", "total_amount"];
const SKIP = ["created_time", "form_id", "page_id", "ad_id", "adset_id", "campaign_id", "is_organic"];

export async function POST(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!/^[a-f0-9]{20,64}$/.test(token)) return NextResponse.json({ ok: false }, { status: 404 });

  let data: Record<string, unknown> = {};
  const type = req.headers.get("content-type") ?? "";
  try {
    if (type.includes("application/json")) data = (await req.json()) as Record<string, unknown>;
    else if (type.includes("form")) data = Object.fromEntries((await req.formData()).entries());
    else {
      const text = await req.text();
      data = text.trim().startsWith("{") ? JSON.parse(text) : Object.fromEntries(new URLSearchParams(text));
    }
  } catch {
    return NextResponse.json({ ok: false, error: "Ma'lumot o'qilmadi" }, { status: 400 });
  }
  for (const [k, v] of req.nextUrl.searchParams) if (!(k in data)) data[k] = v;

  // Bot yashirin maydonni to'ldirgan bo'lsa — lid yaratmaymiz, lekin "ok" qaytaramiz (bot sezmasin)
  if (isHoneypot(data)) return NextResponse.json({ ok: true });

  // Tashqi buyurtma tarkibi (Mebel Market): { order: { no, items: [...], advance, total, region, address, lat, lng } }
  const orderData = sanitizeOrder(data.order);

  // Facebook "field_data" ko'rinishi ham qabul qilinadi
  const flat: Record<string, string> = {};
  const fd = data.field_data;
  if (Array.isArray(fd)) {
    for (const f of fd as { name?: string; values?: unknown[] }[]) {
      if (f?.name) flat[f.name] = (f.values ?? []).map(String).join(", ");
    }
  }
  for (const [k, v] of Object.entries(data)) {
    if (k === "field_data" || k === "order" || v === null || v === undefined) continue;
    flat[k] = typeof v === "object" ? JSON.stringify(v) : String(v);
  }

  let name = "", first = "", last = "", phoneRaw = "", source = "", external = "";
  let budget: number | null = null;
  const extra: string[] = [];
  for (const [rawKey, rawVal] of Object.entries(flat)) {
    const key = rawKey.toLowerCase().trim();
    const val = rawVal.trim();
    if (!val) continue;
    if (NAME.includes(key)) name ||= val;
    else if (FIRST.includes(key)) first ||= val;
    else if (LAST.includes(key)) last ||= val;
    else if (PHONE.includes(key) || key.includes("phone") || key.includes("telefon")) phoneRaw ||= val;
    else if (SOURCE.includes(key)) source ||= val;
    else if (EXTERNAL.includes(key)) external ||= val;
    else if (BUDGET.includes(key)) {
      const n = Number(val.replace(/[^\d]/g, ""));
      if (n > 0 && n < 1e13) budget ??= n;
    }
    else if (["tafsilot", "details", "description", "text"].includes(key)) extra.unshift(val);
    else if (!SKIP.includes(key)) extra.push(`${rawKey.replace(/[_?]+/g, " ").trim()}: ${val}`);
  }
  if (!name && (first || last)) name = `${first} ${last}`.trim();
  const phone = normalizePhone(phoneRaw);

  // So'rovlar limiti (IP, telefon, havola bo'yicha). Baza ishlamasa — lid yo'qolmasin, o'tkazamiz.
  const limit = await checkLeadLimit({ token, ip: clientIp(req.headers), phone: phone ?? (phoneRaw || null) }, leadLimitHit);
  if (!limit.ok) {
    return NextResponse.json(
      { ok: false, error: "So'rovlar juda ko'p. Birozdan keyin qayta urinib ko'ring." },
      { status: 429, headers: { "Retry-After": String(limit.retryAfter) } },
    );
  }
  if (phoneRaw && !phone) extra.unshift(`Telefon (formadan): ${phoneRaw}`);
  if (!name && !phoneRaw) return NextResponse.json({ ok: false, error: "Ism yoki telefon kerak" }, { status: 422 });

  const adm = tryCreateAdminClient();
  if (!adm.ok) return NextResponse.json({ ok: false, code: adm.code }, { status: 503 }); // P1-05: kalit yo'q — 500 emas
  const admin = adm.client;
  const { data: id, error } = await admin.rpc("inbox_ingest_lead", {
    p_token: token,
    p_name: name.slice(0, 200),
    p_phone: phone ?? (phoneRaw ? phoneRaw.slice(0, 30) : ""),
    p_interest: extra.join("\n").slice(0, 2000),
    p_source: source,
    p_external: external.slice(0, 200),
    p_budget: budget,
    p_data: orderData,
  });
  if (error) {
    const notFound = error.message.includes("havola");
    return NextResponse.json({ ok: false, error: notFound ? "Havola noto'g'ri" : "Saqlanmadi" }, { status: notFound ? 404 : 500 });
  }
  await dispatchPending(2).catch(() => 0);
  return NextResponse.json({ ok: true, lead_id: id });
}

type ExtItem = { title: string; qty: number; price: number; color: string | null; options: string | null };

/** Tashqi buyurtmani tozalab, faqat kerakli maydonlarni saqlaymiz */
function sanitizeOrder(raw: unknown): Record<string, unknown> | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  const num = (v: unknown) => {
    const n = typeof v === "number" ? v : Number(String(v ?? "").replace(/[^\d.-]/g, ""));
    return Number.isFinite(n) && n >= 0 && n < 1e13 ? Math.round(n) : null;
  };
  const str = (v: unknown, max = 300) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);
  const items: ExtItem[] = Array.isArray(o.items)
    ? (o.items as Record<string, unknown>[]).slice(0, 30).flatMap((it) => {
        const title = str(it?.title, 200);
        if (!title) return [];
        return [{
          title,
          qty: Math.max(1, Math.min(999, num(it.qty) ?? 1)),
          price: num(it.price) ?? 0,
          color: str(it.color, 80),
          options: str(it.options, 300),
        }];
      })
    : [];
  const lat = Number(o.lat), lng = Number(o.lng);
  return {
    source: str(o.source, 40) ?? "external",
    no: str(String(o.no ?? ""), 40),
    items,
    total: num(o.total),
    advance: num(o.advance),
    region: str(o.region, 100),
    address: str(o.address, 300),
    lat: Number.isFinite(lat) && Math.abs(lat) <= 90 ? lat : null,
    lng: Number.isFinite(lng) && Math.abs(lng) <= 180 ? lng : null,
  };
}
