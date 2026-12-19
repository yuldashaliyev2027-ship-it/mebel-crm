import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { normalizePhone } from "@/lib/leads";

// Meta (Facebook / Instagram) Lead Ads bilan ishlash — faqat serverda.

const GRAPH = "https://graph.facebook.com/v21.0";

export const META_APP_ID = process.env.META_APP_ID ?? "";
export const META_VERIFY_TOKEN = process.env.META_VERIFY_TOKEN ?? "";

export function metaEnabled(): boolean {
  return Boolean(process.env.META_APP_SECRET && META_VERIFY_TOKEN);
}

type GraphError = { error?: { message?: string; code?: number } };

async function graph<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${GRAPH}${path}`, { ...init, cache: "no-store" });
  const json = (await res.json().catch(() => ({}))) as T & GraphError;
  if (!res.ok || json.error) {
    throw new Error(json.error?.message ?? `Meta javobi: ${res.status}`);
  }
  return json;
}

/** Meta yuborgan so'rov haqiqatan Meta'danmi — X-Hub-Signature-256 tekshiruvi */
export function verifySignature(rawBody: string, header: string | null): boolean {
  const secret = process.env.META_APP_SECRET;
  if (!secret || !header?.startsWith("sha256=")) return false;
  const expected = createHmac("sha256", secret).update(rawBody, "utf8").digest("hex");
  const got = header.slice(7);
  if (got.length !== expected.length) return false;
  return timingSafeEqual(Buffer.from(got, "hex"), Buffer.from(expected, "hex"));
}

/**
 * Foydalanuvchi yoki sahifa tokenidan muddatsiz sahifa tokenini olish.
 * Foydalanuvchi tokeni → uzoq muddatli foydalanuvchi tokeni → sahifa tokeni (muddatsiz).
 * Sahifa tokeni berilgan bo'lsa ham ishlaydi.
 */
export async function resolvePageToken(
  pageId: string,
  token: string,
): Promise<{ accessToken: string; name: string }> {
  let base = token;
  const secret = process.env.META_APP_SECRET;
  if (META_APP_ID && secret) {
    try {
      const q = new URLSearchParams({
        grant_type: "fb_exchange_token",
        client_id: META_APP_ID,
        client_secret: secret,
        fb_exchange_token: token,
      });
      const r = await graph<{ access_token: string }>(`/oauth/access_token?${q}`);
      base = r.access_token;
    } catch {
      // Sahifa tokeni bo'lsa almashtirish shart emas — o'zini ishlatamiz
    }
  }

  const page = await graph<{ id: string; name: string; access_token?: string }>(
    `/${encodeURIComponent(pageId)}?fields=id,name,access_token&access_token=${encodeURIComponent(base)}`,
  ).catch(async () =>
    // Token sahifaning o'ziniki bo'lsa access_token maydoni qaytmaydi
    graph<{ id: string; name: string }>(
      `/${encodeURIComponent(pageId)}?fields=id,name&access_token=${encodeURIComponent(base)}`,
    ),
  );

  return { accessToken: ("access_token" in page && page.access_token) || base, name: page.name };
}

/** Sahifani ilovaga "leadgen" hodisasi bilan obuna qilish — busiz Meta lid yubormaydi */
export async function subscribePage(pageId: string, pageToken: string): Promise<void> {
  const body = new URLSearchParams({ subscribed_fields: "leadgen", access_token: pageToken });
  await graph<{ success: boolean }>(`/${encodeURIComponent(pageId)}/subscribed_apps`, {
    method: "POST",
    body,
  });
}

export type ParsedLead = {
  fullName: string | null;
  phone: string | null;
  interest: string;
  platform: string | null;
};

type LeadResponse = {
  field_data?: { name: string; values?: string[] }[];
  platform?: string;
};

const NAME_KEYS = ["full_name", "name", "ism", "ism_familiya", "fio"];
const FIRST_KEYS = ["first_name"];
const LAST_KEYS = ["last_name"];
const PHONE_KEYS = ["phone_number", "phone", "telefon", "tel", "mobile"];

/** Formadagi barcha javoblarni olib, ism/telefonni ajratish, qolganini izohga yozish */
export async function fetchLead(leadgenId: string, pageToken: string): Promise<ParsedLead> {
  const lead = await graph<LeadResponse>(
    `/${encodeURIComponent(leadgenId)}?fields=field_data,platform&access_token=${encodeURIComponent(pageToken)}`,
  );

  let fullName: string | null = null;
  let first = "";
  let last = "";
  let phoneRaw: string | null = null;
  const extra: string[] = [];

  for (const f of lead.field_data ?? []) {
    const key = f.name.toLowerCase();
    const val = (f.values ?? []).join(", ").trim();
    if (!val) continue;
    if (NAME_KEYS.includes(key)) fullName = val;
    else if (FIRST_KEYS.includes(key)) first = val;
    else if (LAST_KEYS.includes(key)) last = val;
    else if (PHONE_KEYS.includes(key) || key.includes("phone")) phoneRaw = phoneRaw ?? val;
    else extra.push(`${humanize(f.name)}: ${val}`);
  }

  if (!fullName && (first || last)) fullName = `${first} ${last}`.trim();
  const phone = normalizePhone(phoneRaw) ?? (phoneRaw ? phoneRaw.slice(0, 30) : null);
  if (phoneRaw && !normalizePhone(phoneRaw)) extra.unshift(`Telefon (formadan): ${phoneRaw}`);

  return { fullName, phone, interest: extra.join("\n").slice(0, 2000), platform: lead.platform ?? null };
}

function humanize(key: string): string {
  const s = key.replace(/[_?]+/g, " ").trim();
  return s.charAt(0).toUpperCase() + s.slice(1);
}
