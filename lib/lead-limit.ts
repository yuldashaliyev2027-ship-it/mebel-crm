import { createHash } from "node:crypto";

/**
 * Ochiq lid havolasi (/api/leads/in/[token]) uchun so'rovlar limiti.
 *
 * Hisoblagich Postgres'da (0047_lead_rate_limit.sql, lead_rate_hit) — serverless'da
 * xotiradagi hisoblagich har instansiyada alohida bo'lgani uchun ishonchsiz.
 * Bazada IP, telefon yoki token ochiq saqlanmaydi: faqat sha256 xeshi.
 * Belgilangan oyna (fixed window): oyna chegarasida qisqa vaqtga ~2x o'tib ketishi mumkin.
 *
 * Bu fayl faqat sof mantiq — testlar bazasiz ishlaydi (tests/lead-limit/lead-limit.test.mjs).
 */

export type LimitScope = "ip" | "phone" | "token";
export type LimitRule = { key: string; scope: LimitScope; windowSec: number; max: number };

/**
 * IP limitlari o'rtacha qilingan: Make.com/Albato/Zapier va Mebel Market serveri
 * bitta IP'dan ko'p lid yuborishi mumkin.
 */
export const LEAD_LIMITS: readonly LimitRule[] = [
  { key: "ip10m", scope: "ip", windowSec: 600, max: 20 },
  { key: "ip1d", scope: "ip", windowSec: 86_400, max: 100 },
  { key: "ph1h", scope: "phone", windowSec: 3_600, max: 3 },
  { key: "tk10m", scope: "token", windowSec: 600, max: 120 },
  { key: "tk1d", scope: "token", windowSec: 86_400, max: 1_000 },
];

/** Bot uchun yashirin maydonlar: formada bo'sh turadi, bot to'ldirsa — jim rad etamiz */
export const HONEYPOT_FIELDS = ["_hp", "_gotcha", "hp_website"] as const;

export type LeadLimitInput = { token: string; ip: string | null; phone: string | null };
export type LimitCheck = { buckets: string[]; windows: number[]; rules: LimitRule[] };
export type LimitDecision =
  | { ok: true; degraded?: boolean }
  | { ok: false; retryAfter: number; rule: string };

/** Bazaga yoziladigan hisoblagich: har bucket uchun +1, yangi qiymatlarni qaytaradi */
export type HitFn = (buckets: string[], windows: number[]) => Promise<number[] | null | undefined>;

function hash(...parts: string[]): string {
  return createHash("sha256").update(parts.join("|")).digest("hex").slice(0, 32);
}

/** Vercel x-real-ip va x-forwarded-for'ni o'zi qo'yadi */
export function clientIp(headers: Headers): string | null {
  const real = headers.get("x-real-ip")?.trim();
  if (real) return real.slice(0, 64);
  const fwd = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return fwd ? fwd.slice(0, 64) : null;
}

export function isHoneypot(data: Record<string, unknown>): boolean {
  return HONEYPOT_FIELDS.some((f) => {
    const v = data[f];
    return typeof v === "string" ? v.trim() !== "" : v !== undefined && v !== null && v !== "";
  });
}

/** Qaysi qoidalar qo'llanadi va qaysi bucket'lar sanaladi (IP/telefon yo'q bo'lsa — o'sha qoida o'tkazib yuboriladi) */
export function buildLimitCheck(input: LeadLimitInput, rules: readonly LimitRule[] = LEAD_LIMITS): LimitCheck {
  const phoneDigits = (input.phone ?? "").replace(/\D/g, "");
  const value: Record<LimitScope, string | null> = {
    token: input.token,
    ip: input.ip?.trim() ? input.ip.trim() : null,
    phone: phoneDigits.length >= 7 ? phoneDigits : null,
  };
  const out: LimitCheck = { buckets: [], windows: [], rules: [] };
  for (const r of rules) {
    const v = value[r.scope];
    if (!v) continue;
    out.buckets.push(`${r.key}:${hash(input.token, r.scope, v)}`);
    out.windows.push(r.windowSec);
    out.rules.push(r);
  }
  return out;
}

/** Oyna tugashigacha qolgan soniya (SQL'dagi bilan bir xil: floor(now / w) * w) */
export function secondsToReset(windowSec: number, nowMs: number): number {
  const now = Math.floor(nowMs / 1000);
  return windowSec - (now % windowSec);
}

export function evaluate(rules: LimitRule[], counts: number[], nowMs: number): LimitDecision {
  let blocked: { ok: false; retryAfter: number; rule: string } | null = null;
  for (let i = 0; i < rules.length; i++) {
    const r = rules[i];
    if (!(counts[i] > r.max)) continue;
    const retryAfter = secondsToReset(r.windowSec, nowMs);
    if (!blocked || retryAfter > blocked.retryAfter) blocked = { ok: false, retryAfter, rule: r.key };
  }
  return blocked ?? { ok: true };
}

/**
 * Limitni tekshiradi. Baza xato bersa (masalan, migratsiya hali qo'llanmagan) — lidni
 * yo'qotmaslik uchun o'tkazib yuboramiz (fail-open) va ogohlantirish yozamiz.
 */
export async function checkLeadLimit(
  input: LeadLimitInput,
  hit: HitFn,
  opts: { rules?: readonly LimitRule[]; now?: () => number } = {},
): Promise<LimitDecision> {
  const check = buildLimitCheck(input, opts.rules ?? LEAD_LIMITS);
  if (check.buckets.length === 0) return { ok: true };
  let counts: number[] | null | undefined;
  try {
    counts = await hit(check.buckets, check.windows);
  } catch (e) {
    console.warn("lead-limit: hisoblagich ishlamadi, so'rov o'tkazildi:", e instanceof Error ? e.message : e);
    return { ok: true, degraded: true };
  }
  if (!Array.isArray(counts) || counts.length !== check.buckets.length || counts.some((n) => typeof n !== "number")) {
    console.warn("lead-limit: hisoblagich javobi noto'g'ri, so'rov o'tkazildi");
    return { ok: true, degraded: true };
  }
  return evaluate(check.rules, counts, (opts.now ?? Date.now)());
}
