// Davr chegaralari — Asia/Tashkent (UTC+5, yozgi vaqt yo'q), YARIM OCHIQ oraliq:
// [dan 00:00, gacha+1 kun 00:00). `.lte(23:59:59)` ishlatilmaydi — u 23:59:59.x
// dagi to'lovlarni tushirib qoldirardi (QA audit P0-03). SQL tomonda: _period_bounds().

const DAY = 86_400_000;
export const isIsoDate = (s?: string | null): s is string => {
  if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const t = Date.parse(`${s}T00:00:00Z`);
  return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === s; // 2025-02-30 → rad
};

/** "YYYY-MM-DD" (Toshkent kuni) → shu kun boshining UTC ISO vaqti */
export function tashkentDayStart(date: string): string {
  return new Date(Date.parse(`${date}T00:00:00+05:00`)).toISOString();
}

/** "YYYY-MM-DD" + n kun */
export function addDays(date: string, n: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
}

/** Yarim ochiq davr: paid_at >= fromIso AND paid_at < toIsoExclusive */
export function periodBounds(from: string, to: string): { fromIso: string; toIsoExclusive: string } {
  if (!isIsoDate(from) || !isIsoDate(to) || to < from) throw new Error("Sana oralig'i noto'g'ri");
  return { fromIso: tashkentDayStart(from), toIsoExclusive: tashkentDayStart(addDays(to, 1)) };
}
