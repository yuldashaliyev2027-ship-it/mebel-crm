import "server-only";
import { createSign } from "node:crypto";
import { HttpError, withRetry } from "./retry.ts";

// Google Sheets o'quvchisi — FAQAT O'QISH (scope: spreadsheets.readonly).
// Yozish huquqi umuman so'ralmaydi: kalit o'g'irlansa ham jadvalni buzib bo'lmaydi.
// Sozlash (Boss ishtiroki kerak — Google akkaunt):
//   1) Google Cloud → Service account yaratish → JSON kalit.
//   2) IBRAT MARKETING OS jadvalini service account email'iga "Ko'ruvchi" qilib ulashish.
//   3) Vercel env: GOOGLE_SERVICE_ACCOUNT_JSON (butun JSON), IBRAT_SHEET_ID.

export function sheetsStatus() {
  return { configured: !!process.env.GOOGLE_SERVICE_ACCOUNT_JSON && !!process.env.IBRAT_SHEET_ID };
}

let cached: { token: string; exp: number } | null = null;

async function accessToken(): Promise<string> {
  if (cached && cached.exp > Date.now() + 60_000) return cached.token;
  const sa = JSON.parse(process.env.GOOGLE_SERVICE_ACCOUNT_JSON || "{}") as { client_email?: string; private_key?: string };
  if (!sa.client_email || !sa.private_key) throw new Error("GOOGLE_SERVICE_ACCOUNT_JSON sozlanmagan");
  const now = Math.floor(Date.now() / 1000);
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const unsigned = `${b64({ alg: "RS256", typ: "JWT" })}.${b64({
    iss: sa.client_email,
    scope: "https://www.googleapis.com/auth/spreadsheets.readonly",
    aud: "https://oauth2.googleapis.com/token",
    iat: now,
    exp: now + 3600,
  })}`;
  const sig = createSign("RSA-SHA256").update(unsigned).sign(sa.private_key).toString("base64url");
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${unsigned}.${sig}` }),
    cache: "no-store",
  });
  if (!res.ok) throw new HttpError(res.status, "Google token olinmadi");
  const body = (await res.json()) as { access_token: string; expires_in: number };
  cached = { token: body.access_token, exp: Date.now() + body.expires_in * 1000 };
  return cached.token;
}

/** Diapazonni o'qish (formatlangan qiymatlar, xuddi jadvalda ko'ringandek). */
export async function readRange(range: string): Promise<string[][]> {
  const id = process.env.IBRAT_SHEET_ID;
  if (!id) throw new Error("IBRAT_SHEET_ID sozlanmagan");
  return withRetry(async () => {
    const token = await accessToken();
    const res = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${id}/values/${encodeURIComponent(range)}?valueRenderOption=FORMATTED_VALUE`,
      { headers: { authorization: `Bearer ${token}` }, cache: "no-store" },
    );
    if (!res.ok) throw new HttpError(res.status, `Sheets API: ${res.status}`);
    const body = (await res.json()) as { values?: string[][] };
    return body.values ?? [];
  });
}
