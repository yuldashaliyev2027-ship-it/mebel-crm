// To'lov va yetkazish ro'yxatlari (server va client)

export type PaymentDirection = "in" | "out";
export type PaymentKind = "advance" | "balance" | "factory" | "delivery" | "refund" | "other";
export type PaymentMethod = "cash" | "card" | "transfer";
export type DeliveryStatus = "planned" | "on_the_way" | "delivered" | "failed";

export const KIND_LABEL: Record<PaymentKind, string> = {
  advance: "Avans",
  balance: "Qoldiq",
  factory: "Zavodga to'lov",
  delivery: "Yetkazish xarajati",
  refund: "Mijozga qaytarildi",
  other: "Boshqa",
};

export const METHOD_LABEL: Record<PaymentMethod, string> = {
  cash: "Naqd",
  card: "Karta",
  transfer: "O'tkazma",
};

export const DELIVERY_STATUS: Record<DeliveryStatus, { label: string; badge: string }> = {
  planned: { label: "Rejada", badge: "bg-slate-100 text-slate-700" },
  on_the_way: { label: "Yo'lda", badge: "bg-violet-50 text-violet-800" },
  delivered: { label: "Topshirildi", badge: "bg-emerald-50 text-emerald-800" },
  failed: { label: "Topshirilmadi", badge: "bg-rose-50 text-rose-800" },
};

/** Formadagi to'lov turlari: yo'nalish + tur bitta tanlovda */
export type PaymentOption = { key: string; label: string; direction: PaymentDirection; kind: PaymentKind; needsCost?: boolean };

export const ORDER_PAYMENT_OPTIONS: PaymentOption[] = [
  { key: "in-advance", label: "Mijozdan avans", direction: "in", kind: "advance" },
  { key: "in-balance", label: "Mijozdan qoldiq", direction: "in", kind: "balance" },
  { key: "in-refund", label: "Mijozga qaytarish", direction: "in", kind: "refund" },
  { key: "out-factory", label: "Zavodga to'lov", direction: "out", kind: "factory", needsCost: true },
  { key: "out-delivery", label: "Yetkazish xarajati", direction: "out", kind: "delivery", needsCost: true },
];

export type AccountKind = "cash" | "card" | "bank";
export const ACCOUNT_KIND_LABEL: Record<AccountKind, string> = { cash: "Kassa (naqd)", card: "Karta", bank: "Bank hisob" };

/** Toshkent bo'yicha bugungi sana "YYYY-MM-DD" */
export function tashkentToday(offsetDays = 0): string {
  return new Date(Date.now() + 5 * 3_600_000 + offsetDays * 86_400_000).toISOString().slice(0, 10);
}

// Deterministik (hydration xavfsiz) — lib/format.ts
export { formatDateTime } from "./format";
