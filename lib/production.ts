// Ishlab chiqarish bosqichlari (bazadagi production_stage enum bilan bir xil tartibda)

export type ProductionStage = "measure" | "design" | "cutting" | "assembly" | "finishing" | "ready";

export const PRODUCTION_STAGES: { key: ProductionStage; label: string; short: string }[] = [
  { key: "measure", label: "Zamer", short: "Zamer" },
  { key: "design", label: "Dizayn / chizma", short: "Dizayn" },
  { key: "cutting", label: "Kesish", short: "Kesish" },
  { key: "assembly", label: "Yig'ish", short: "Yig'ish" },
  { key: "finishing", label: "Pardoz / bo'yoq", short: "Pardoz" },
  { key: "ready", label: "Tayyor", short: "Tayyor" },
];

export const STAGE_LABEL = Object.fromEntries(PRODUCTION_STAGES.map((s) => [s.key, s.label])) as Record<
  ProductionStage,
  string
>;

export function nextStage(s: ProductionStage | null): ProductionStage | null {
  if (!s) return "measure";
  const i = PRODUCTION_STAGES.findIndex((x) => x.key === s);
  return PRODUCTION_STAGES[i + 1]?.key ?? null;
}

/** Zavod muddatiga qarab rang: kechikdi / 2 kun qoldi / joyida */
export function dueTone(daysLeft: number | null | undefined): "late" | "soon" | "ok" | null {
  if (daysLeft == null) return null;
  if (daysLeft < 0) return "late";
  if (daysLeft <= 2) return "soon";
  return "ok";
}

export function dueText(daysLeft: number | null | undefined): string {
  if (daysLeft == null) return "muddat yo'q";
  if (daysLeft < 0) return `${-daysLeft} kun kechikdi`;
  if (daysLeft === 0) return "bugun";
  return `${daysLeft} kun qoldi`;
}

export const TONE_CLASS = {
  late: "bg-rose-50 text-rose-700",
  soon: "bg-amber-50 text-amber-800",
  ok: "bg-slate-100 text-slate-600",
} as const;

/** Telefon rasmlari uchun yuklash cheklovi */
export const MAX_PHOTO_BYTES = 10 * 1024 * 1024;
