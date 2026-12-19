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

/** "Facebook bilan ulash" tugmasi uchun App ID ham kerak */
export function metaLoginEnabled(): boolean {
  return metaEnabled() && Boolean(META_APP_ID);
}

export const META_SCOPES = [
  "pages_show_list",
  "pages_read_engagement",
  "pages_manage_metadata",
  "pages_manage_ads",
  "leads_retrieval",
  "business_management",
];

/** Facebook kirish oynasi manzili */
export function loginUrl(redirectUri: string, state: string): string {
  const q = new URLSearchParams({
    client_id: META_APP_ID,
    redirect_uri: redirectUri,
    state,
    response_type: "code",
  });
  // "Facebook Login for Business" konfiguratsiyasi bo'lsa — o'sha, aks holda ruxsatlar ro'yxati
  const configId = process.env.META_LOGIN_CONFIG_ID;
  if (configId) q.set("config_id", configId);
  else q.set("scope", META_SCOPES.join(","));
  return `https://www.facebook.com/v21.0/dialog/oauth?${q}`;
}

/** Kirishdan qaytgan code → uzoq muddatli (≈60 kun) foydalanuvchi tokeni + ismi */
export async function exchangeCode(
  code: string,
  redirectUri: string,
): Promise<{ token: string; userId: string; userName: string }> {
  const secret = process.env.META_APP_SECRET ?? "";
  const short = await graph<{ access_token: string }>(
    `/oauth/access_token?${new URLSearchParams({
      client_id: META_APP_ID,
      client_secret: secret,
      redirect_uri: redirectUri,
      code,
    })}`,
  );
  const long = await graph<{ access_token: string }>(
    `/oauth/access_token?${new URLSearchParams({
      grant_type: "fb_exchange_token",
      client_id: META_APP_ID,
      client_secret: secret,
      fb_exchange_token: short.access_token,
    })}`,
  ).catch(() => short);
  const me = await graph<{ id: string; name: string }>(
    `/me?fields=id,name&access_token=${encodeURIComponent(long.access_token)}`,
  );
  return { token: long.access_token, userId: me.id, userName: me.name };
}

export type FbPage = { id: string; name: string; access_token: string; picture?: string };

/** Foydalanuvchi boshqaradigan sahifalar (sahifa tokenlari bilan — muddatsiz) */
export async function listPages(userToken: string): Promise<FbPage[]> {
  const out: FbPage[] = [];
  let url: string | null =
    `/me/accounts?fields=id,name,access_token,picture{url}&limit=100&access_token=${encodeURIComponent(userToken)}`;
  for (let i = 0; url && i < 5; i++) {
    const r: {
      data: { id: string; name: string; access_token: string; picture?: { data?: { url?: string } } }[];
      paging?: { next?: string };
    } = await graph(url);
    for (const p of r.data) out.push({ id: p.id, name: p.name, access_token: p.access_token, picture: p.picture?.data?.url });
    url = r.paging?.next ? r.paging.next.replace("https://graph.facebook.com/v21.0", "") : null;
  }
  return out;
}

export type FbForm = { id: string; name: string; status: string };

export async function listForms(pageId: string, pageToken: string): Promise<FbForm[]> {
  const r = await graph<{ data: FbForm[] }>(
    `/${encodeURIComponent(pageId)}/leadgen_forms?fields=id,name,status&limit=100&access_token=${encodeURIComponent(pageToken)}`,
  );
  return r.data;
}

/** Ilovaning o'zini Page → leadgen webhook'iga obuna qilish (Meta panelida qo'lda qilish shart emas) */
export async function ensureAppSubscription(callbackUrl: string): Promise<void> {
  if (!META_APP_ID) return; // App ID yo'q bo'lsa — Meta panelida qo'lda sozlangan deb hisoblaymiz
  const secret = process.env.META_APP_SECRET ?? "";
  const body = new URLSearchParams({
    object: "page",
    callback_url: callbackUrl,
    fields: "leadgen",
    verify_token: META_VERIFY_TOKEN,
    include_values: "true",
    access_token: `${META_APP_ID}|${secret}`,
  });
  await graph<{ success: boolean }>(`/${META_APP_ID}/subscriptions`, { method: "POST", body });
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
