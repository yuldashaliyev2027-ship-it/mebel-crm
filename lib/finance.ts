// Dates from the CRM are calendar dates in Asia/Tashkent (UTC+5).
const DAY = 86_400_000;
export function validDay(day: unknown): day is string {
  if (typeof day !== "string" || !/^[1-9]\d{3}-\d{2}-\d{2}$/.test(day)) return false;
  const time = Date.parse(day + "T00:00:00Z");
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === day;
}

export function cashPeriod(from: unknown, to: unknown) {
  if (!validDay(from) || !validDay(to) || from > to) return null;
  return {
    start: new Date(from + "T00:00:00+05:00").toISOString(),
    endExclusive: new Date(Date.parse(to + "T00:00:00+05:00") + DAY).toISOString(),
  };
}

export function validAmount(amount: unknown): amount is number {
  return typeof amount === "number" && Number.isSafeInteger(amount) && amount > 0;
}

// Accept whole sums, consistently grouped thousands and e.g. "1,5 mln".
// A minus sign or a typo must never turn into a different positive payment.
export function moneyInput(raw: string): number | null {
  const value = raw.trim().toLowerCase().replace(/[\u00a0\u202f]/g, " ");
  const mln = /^(\d+)(?:[.,](\d{1,6}))?\s*(?:m|mln)$/.exec(value);
  let amount: number;
  if (mln) amount = Number(mln[1] + (mln[2] ?? "").padEnd(6, "0"));
  else if (/^\d+$/.test(value)) amount = Number(value);
  else if (/^\d{1,3}([ .,])\d{3}(?:\1\d{3})*$/.test(value)) amount = Number(value.replace(/[ .,]/g, ""));
  else return null;
  return Number.isSafeInteger(amount) ? amount : null;
}

type Page<T> = { data: T[] | null; error: unknown; count: number | null };

// Read all RLS-visible rows with an explicit stable sort in each caller.
// Never display a partial sum or a misleading zero if a page cannot be read.
export async function readAll<T>(
  request: (from: number, to: number) => PromiseLike<Page<T>>,
  key: (row: T) => string,
): Promise<T[] | null> {
  const rows: T[] = [];
  const seen = new Set<string>();
  let expected: number | undefined;
  try {
    do {
      const { data, error, count } = await request(rows.length, rows.length + 499);
      if (error || !data || count == null || !Number.isSafeInteger(count) || count < 0) return null;
      expected ??= count;
      if (count !== expected || rows.length + data.length > count || (!data.length && count > rows.length)) return null;
      for (const row of data) {
        const id = key(row);
        if (!id || seen.has(id)) return null;
        seen.add(id);
        rows.push(row);
      }
    } while (rows.length < expected);
    return rows;
  } catch {
    return null;
  }
}

type CashRow = { amount: number; direction: string; kind: string; method: string; order_id: string | null; order: unknown };
export function sign(r: Pick<CashRow, "direction" | "kind">) {
  return r.direction === "out" || r.kind === "refund" ? -1 : 1;
}

export function cashSummary<T extends CashRow>(payments: T[]) {
  const rows: T[] = [];
  const byMethod = new Map<string, { inn: number; out: number }>();
  let inTotal = 0, outTotal = 0, excluded = 0;
  for (const r of payments) {
    if (r.order_id != null) {
      const order = Array.isArray(r.order) ? r.order[0] : r.order;
      if (typeof order?.is_test !== "boolean") return null;
      if (order.is_test) { excluded++; continue; }
    }
    if (!validAmount(r.amount) || !["in", "out"].includes(r.direction)) return null;
    const m = byMethod.get(r.method) ?? { inn: 0, out: 0 };
    if (sign(r) > 0) { inTotal += r.amount; m.inn += r.amount; }
    else { outTotal += r.amount; m.out += r.amount; }
    if (!Number.isSafeInteger(inTotal) || !Number.isSafeInteger(outTotal)) return null;
    byMethod.set(r.method, m);
    rows.push(r);
  }
  return { rows, byMethod, inTotal, outTotal, excluded };
}
