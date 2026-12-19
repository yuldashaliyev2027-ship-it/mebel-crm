// Lidlar uchun umumiy ro'yxatlar va formatlash (server va client ikkalasida ishlaydi)

export type LeadStage = "new" | "contacted" | "offer" | "won" | "lost";
export type LeadSource =
  | "instagram"
  | "zayd_market"
  | "facebook"
  | "telegram"
  | "tiktok"
  | "youtube"
  | "phone"
  | "referral"
  | "other";

export const STAGES: { key: LeadStage; label: string; dot: string; col: string }[] = [
  { key: "new", label: "Yangi", dot: "bg-slate-400", col: "bg-slate-100" },
  { key: "contacted", label: "Bog'lanildi", dot: "bg-sky-500", col: "bg-sky-50" },
  { key: "offer", label: "Taklif berildi", dot: "bg-amber-500", col: "bg-amber-50" },
  { key: "won", label: "Tasdiqlandi", dot: "bg-emerald-500", col: "bg-emerald-50" },
  { key: "lost", label: "Yo'qotildi", dot: "bg-rose-500", col: "bg-rose-50" },
];
export const STAGE_LABEL = Object.fromEntries(STAGES.map((s) => [s.key, s.label])) as Record<
  LeadStage,
  string
>;

export const SOURCES: { key: LeadSource; label: string }[] = [
  { key: "instagram", label: "Instagram" },
  { key: "zayd_market", label: "Mebel Market" },
  { key: "facebook", label: "Facebook" },
  { key: "telegram", label: "Telegram" },
  { key: "tiktok", label: "TikTok" },
  { key: "youtube", label: "YouTube" },
  { key: "phone", label: "Qo'ng'iroq" },
  { key: "referral", label: "Tavsiya" },
  { key: "other", label: "Boshqa" },
];
export const SOURCE_LABEL = Object.fromEntries(SOURCES.map((s) => [s.key, s.label])) as Record<
  LeadSource,
  string
>;

/** Tez tanlash uchun yo'qotish sabablari */
export const LOST_REASONS = [
  "Narx qimmat",
  "Boshqa joydan oldi",
  "Javob bermayapti",
  "Muddat to'g'ri kelmadi",
  "Fikridan qaytdi",
];

/** "90 123 45 67", "+998901234567", "998-90-123-45-67" → "+998901234567". Noto'g'ri bo'lsa null. */
export function normalizePhone(raw: string | null | undefined): string | null {
  const d = (raw ?? "").replace(/\D/g, "");
  if (d.length === 9) return "+998" + d;
  if (d.length === 12 && d.startsWith("998")) return "+" + d;
  return null;
}

/** "+998901234567" → "+998 90 123 45 67" */
export function formatPhone(p: string | null | undefined): string {
  const d = (p ?? "").replace(/\D/g, "");
  if (d.length !== 12) return p ?? "";
  return `+${d.slice(0, 3)} ${d.slice(3, 5)} ${d.slice(5, 8)} ${d.slice(8, 10)} ${d.slice(10)}`;
}

export function formatSum(n: number | null | undefined): string {
  if (n == null) return "";
  return new Intl.NumberFormat("uz-UZ").format(n) + " so'm";
}

/** "15 000 000", "15 mln", "15m" → 15000000 */
export function parseSum(raw: string | null | undefined): number | null {
  const s = (raw ?? "").toLowerCase().replace(/\s/g, "").replace(",", ".");
  if (!s) return null;
  const m = s.match(/^(\d+(?:\.\d+)?)(mln|m)?$/);
  if (!m) {
    const digits = s.replace(/\D/g, "");
    return digits ? Number(digits) : null;
  }
  return Math.round(Number(m[1]) * (m[2] ? 1_000_000 : 1));
}

/** Toshkent vaqti bo'yicha "bugun", "ertaga", "3 kun kechikdi" */
export function contactLabel(iso: string | null): { text: string; tone: "late" | "today" | "later" } | null {
  if (!iso) return null;
  const day = (d: Date) =>
    Math.floor(new Date(d.toLocaleString("en-US", { timeZone: "Asia/Tashkent" })).setHours(0, 0, 0, 0) / 86_400_000);
  const diff = day(new Date(iso)) - day(new Date());
  if (diff < 0) return { text: `${-diff} kun kechikdi`, tone: "late" };
  if (diff === 0) return { text: "Bugun", tone: "today" };
  if (diff === 1) return { text: "Ertaga", tone: "later" };
  return { text: `${diff} kundan keyin`, tone: "later" };
}
