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

export const PERIODS = ["today", "yesterday", "7d", "30d", "month", "prev_month", "year", "custom"] as const;
export type PeriodKey = (typeof PERIODS)[number];
export const PERIOD_LABEL: Record<PeriodKey, string> = {
  today: "Bugun", yesterday: "Kecha", "7d": "7 kun", "30d": "30 kun", month: "Shu oy", prev_month: "O'tgan oy", year: "Shu yil", custom: "Oraliq",
};
/** Toshkent bo'yicha bugungi sana */
export const tashkentToday = (now = Date.now()) => new Date(now + 5 * 3_600_000).toISOString().slice(0, 10);

/** Nomli davr → [from, to] (ikkalasi ham kiradi). custom: from/to tekshiriladi, xato bo'lsa — shu oy. */
export function namedPeriod(key: string | undefined | null, today = tashkentToday(), custom?: { from?: string; to?: string }): { key: PeriodKey; from: string; to: string; label: string } {
  const k = (PERIODS as readonly string[]).includes(key ?? "") ? (key as PeriodKey) : "month";
  const mk = (from: string, to: string, kk: PeriodKey = k) => ({ key: kk, from, to, label: kk === "custom" ? `${from} – ${to}` : PERIOD_LABEL[kk] });
  const monthStart = today.slice(0, 8) + "01";
  switch (k) {
    case "today": return mk(today, today);
    case "yesterday": { const y = addDays(today, -1); return mk(y, y); }
    case "7d": return mk(addDays(today, -6), today);
    case "30d": return mk(addDays(today, -29), today);
    case "prev_month": { const last = addDays(monthStart, -1); return mk(last.slice(0, 8) + "01", last); }
    case "year": return mk(today.slice(0, 4) + "-01-01", today);
    case "custom":
      if (isIsoDate(custom?.from) && isIsoDate(custom?.to) && custom!.from! <= custom!.to! && custom!.to! <= addDays(custom!.from!, 366)) return mk(custom!.from!, custom!.to!);
      return mk(monthStart, today, "month");
    default: return mk(monthStart, today);
  }
}

/** Telegram argumenti → davr kaliti: "bugun", "kecha", "7", "30", "oy", "otgan", "yil" */
export function periodFromWord(w: string | undefined): PeriodKey {
  const s = (w ?? "").toLowerCase().replace(/[‘’`]/g, "'");
  if (/^(bugun|today)$/.test(s)) return "today";
  if (/^(kecha|yesterday)$/.test(s)) return "yesterday";
  if (/^7/.test(s) || s === "hafta") return "7d";
  if (/^30/.test(s)) return "30d";
  if (/^(o'?tgan|otgan|prev)/.test(s)) return "prev_month";
  if (/^(yil|year)$/.test(s)) return "year";
  return "month";
}
