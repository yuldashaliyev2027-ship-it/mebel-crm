// Deterministik formatlash: server (Node ICU) va brauzer bir xil matn chiqaradi.
// Intl/toLocaleString("uz-UZ") Node va brauzerlarda turlicha natija beradi
// ("19/12, 11:07" va "19.12, 11:07") — bu React hydration xatosiga olib keladi.
// O'zbekistonda yozgi vaqt yo'q: Asia/Tashkent = doimo UTC+5.

const TZ_OFFSET_MS = 5 * 3_600_000;
const NBSP = "\u00a0";

/** 8000000 → "8 000 000" (bo'shliq — uzilmaydigan) */
export function formatNumber(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return "";
  const neg = n < 0;
  const digits = String(Math.round(Math.abs(n)));
  const grouped = digits.replace(/\B(?=(\d{3})+(?!\d))/g, NBSP);
  return (neg ? "−" : "") + grouped;
}

/** 8000000 → "8 000 000 so'm" */
export function formatSum(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return "";
  return formatNumber(n) + " so'm";
}

function tashkentParts(input: string | number | Date) {
  const d = new Date(new Date(input).getTime() + TZ_OFFSET_MS);
  const pad = (x: number) => String(x).padStart(2, "0");
  return {
    y: d.getUTCFullYear(),
    m: pad(d.getUTCMonth() + 1),
    d: pad(d.getUTCDate()),
    hh: pad(d.getUTCHours()),
    mm: pad(d.getUTCMinutes()),
  };
}

/** "19.12, 11:07" (Toshkent vaqti) */
export function formatDateTime(iso: string | number | Date | null | undefined): string {
  if (iso == null || iso === "") return "";
  const p = tashkentParts(iso);
  return `${p.d}.${p.m}, ${p.hh}:${p.mm}`;
}

/** "19.12.2026, 11:07" (Toshkent vaqti) */
export function formatDateTimeFull(iso: string | number | Date | null | undefined): string {
  if (iso == null || iso === "") return "";
  const p = tashkentParts(iso);
  return `${p.d}.${p.m}.${p.y}, ${p.hh}:${p.mm}`;
}

/** "19.12.2026" (Toshkent sanasi). "YYYY-MM-DD" ham qabul qiladi. */
export function formatDate(iso: string | number | Date | null | undefined): string {
  if (iso == null || iso === "") return "";
  if (typeof iso === "string" && /^\d{4}-\d{2}-\d{2}$/.test(iso)) {
    const [y, m, d] = iso.split("-");
    return `${d}.${m}.${y}`;
  }
  const p = tashkentParts(iso);
  return `${p.d}.${p.m}.${p.y}`;
}

/** Toshkent bo'yicha kun raqami (UTC kunlaridan hisob) — sanalar farqi uchun */
export function tashkentDayNumber(input: string | number | Date): number {
  return Math.floor((new Date(input).getTime() + TZ_OFFSET_MS) / 86_400_000);
}
