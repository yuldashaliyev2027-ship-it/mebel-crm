// Buyurtmalar uchun umumiy ro'yxatlar (server va client)

export type OrderStatus =
  | "draft"
  | "confirmed"
  | "advance_paid"
  | "sent_to_factory"
  | "in_production"
  | "quality_check"
  | "ready"
  | "delivering"
  | "installing"
  | "delivered"
  | "closed"
  | "cancelled";

export const ORDER_STATUS: Record<OrderStatus, { label: string; badge: string }> = {
  draft: { label: "Qoralama", badge: "bg-slate-100 text-slate-700" },
  confirmed: { label: "Tasdiqlangan", badge: "bg-sky-50 text-sky-800" },
  advance_paid: { label: "Avans olindi", badge: "bg-cyan-50 text-cyan-800" },
  sent_to_factory: { label: "Zavodga yuborildi", badge: "bg-indigo-50 text-indigo-800" },
  in_production: { label: "Ishlab chiqarishda", badge: "bg-amber-50 text-amber-800" },
  quality_check: { label: "Sifat nazorati", badge: "bg-orange-50 text-orange-800" },
  ready: { label: "Tayyor", badge: "bg-teal-50 text-teal-800" },
  delivering: { label: "Yo'lda", badge: "bg-violet-50 text-violet-800" },
  installing: { label: "O'rnatilmoqda", badge: "bg-fuchsia-50 text-fuchsia-800" },
  delivered: { label: "Topshirildi", badge: "bg-emerald-50 text-emerald-800" },
  closed: { label: "Yopildi", badge: "bg-emerald-100 text-emerald-900" },
  cancelled: { label: "Bekor qilindi", badge: "bg-rose-50 text-rose-800" },
};

/** Tarkibini tahrirlash mumkin bo'lgan holatlar (zavodga yuborilguncha) */
export const EDITABLE: OrderStatus[] = ["draft", "confirmed", "advance_paid"];

/** Zavod ishlayotgan holatlar (zavod portali va ishlab chiqarish doskasi) */
export const IN_FACTORY: OrderStatus[] = ["sent_to_factory", "in_production", "quality_check", "ready"];

/** Har holatdan qaysi tugmalar ko'rinadi (bazadagi orders_status_guard bilan mos) */
export const NEXT_ACTIONS: Partial<
  Record<OrderStatus, { to: OrderStatus; label: string; tone?: "primary" | "danger" | "ghost" }[]>
> = {
  draft: [
    { to: "confirmed", label: "Tasdiqlash", tone: "primary" },
    { to: "cancelled", label: "Bekor qilish", tone: "danger" },
  ],
  confirmed: [
    { to: "sent_to_factory", label: "Zavodga yuborish", tone: "primary" },
    { to: "draft", label: "Qoralamaga qaytarish", tone: "ghost" },
    { to: "cancelled", label: "Bekor qilish", tone: "danger" },
  ],
  advance_paid: [
    { to: "sent_to_factory", label: "Zavodga yuborish", tone: "primary" },
    { to: "confirmed", label: "Tasdiqlanganga qaytarish", tone: "ghost" },
    { to: "cancelled", label: "Bekor qilish", tone: "danger" },
  ],
  quality_check: [
    { to: "ready", label: "✓ Sifatdan o'tdi — Tayyor", tone: "primary" },
    { to: "in_production", label: "Nuqson bor — zavodga qaytarish", tone: "ghost" },
  ],
  delivering: [{ to: "installing", label: "O'rnatish boshlandi", tone: "primary" }],
  sent_to_factory: [
    { to: "confirmed", label: "Zavoddan qaytarib olish", tone: "ghost" },
    { to: "cancelled", label: "Bekor qilish", tone: "danger" },
  ],
  cancelled: [{ to: "draft", label: "Qayta tiklash", tone: "ghost" }],
};

export const CATEGORIES = ["Oshxona", "Yotoqxona", "Yumshoq mebel", "Shkaf-kupe", "Mehmonxona", "Bolalar", "Ofis", "Boshqa"];

export function formatSize(w?: number | null, h?: number | null, d?: number | null): string {
  const parts = [w, h, d].filter((x): x is number => !!x);
  return parts.length ? parts.join(" × ") + " mm" : "";
}

export type OrderItemInput = {
  id?: string | null;
  product_id?: string | null;
  title: string;
  width_mm?: number | null;
  height_mm?: number | null;
  depth_mm?: number | null;
  material?: string | null;
  color?: string | null;
  qty: number;
  sale_price: number;
  cost_price?: number | null;
  sketch_url?: string | null;
  notes?: string | null;
};

export type OrderInput = {
  id?: string | null;
  lead_id?: string | null;
  customer: { id?: string | null; full_name?: string; phone?: string; address?: string };
  factory_id?: string | null;
  deadline?: string | null;
  delivery_address?: string | null;
  notes?: string | null;
  discount?: number | null;
  /** Tashqi manba (Mebel Market) aytgan avans — kassaga avtomatik yozilmaydi */
  expected_advance?: number | null;
  items: OrderItemInput[];
};

/** Bundan kichik tannarx "kiritilmagan" hisoblanadi (bazadagi _cost_guard bilan bir xil) */
export const MIN_COST = 1000;
