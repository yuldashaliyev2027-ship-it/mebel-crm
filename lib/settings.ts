// Kompaniya sozlamalari: ro'yxatlar bo'sh bo'lsa standart qiymatlar ishlatiladi
import { CATEGORIES } from "@/lib/orders";
import { LOST_REASONS } from "@/lib/leads";

export type CompanySettings = {
  product_categories?: string[];
  lost_reasons?: string[];
};

export function categoriesOf(s: CompanySettings | null | undefined): string[] {
  return s?.product_categories?.length ? s.product_categories : CATEGORIES;
}

export function lostReasonsOf(s: CompanySettings | null | undefined): string[] {
  return s?.lost_reasons?.length ? s.lost_reasons : LOST_REASONS;
}

/** Matn maydonidagi qatorlardan toza ro'yxat */
export function parseList(raw: string, max = 30): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const line of raw.split(/\r?\n|,/)) {
    const v = line.trim().replace(/\s+/g, " ").slice(0, 60);
    if (v.length < 2 || seen.has(v.toLowerCase())) continue;
    seen.add(v.toLowerCase());
    out.push(v);
    if (out.length >= max) break;
  }
  return out;
}

/** Server komponentlarda: joriy kompaniya ro'yxatlari */
export async function companyLists(
  supabase: { from: (t: string) => any }, // eslint-disable-line @typescript-eslint/no-explicit-any
  companyId: string,
): Promise<{ categories: string[]; lostReasons: string[] }> {
  const { data } = await supabase.from("companies").select("settings").eq("id", companyId).maybeSingle();
  const s = (data?.settings ?? {}) as CompanySettings;
  return { categories: categoriesOf(s), lostReasons: lostReasonsOf(s) };
}
