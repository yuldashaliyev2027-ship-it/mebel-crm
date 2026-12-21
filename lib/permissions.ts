// Ruxsatlar va lavozim shablonlari.
// Kalitlar SQL'dagi `permissions` jadvali bilan bir xil bo'lishi SHART.

export type Role = "owner" | "director" | "sales" | "marketing" | "coordinator" | "cashier" | "warehouse" | "driver";

export const PERMISSIONS = [
  { key: "leads.view_all", label: "Barcha lidlarni ko'rish", group: "Lidlar" },
  { key: "leads.edit", label: "Lid yaratish va tahrirlash", group: "Lidlar" },
  { key: "orders.view_all", label: "Barcha buyurtmalarni ko'rish", group: "Buyurtmalar" },
  { key: "orders.edit", label: "Buyurtma yaratish va tahrirlash", group: "Buyurtmalar" },
  { key: "production.edit", label: "Ishlab chiqarish bosqichini yangilash", group: "Buyurtmalar" },
  { key: "costs.view", label: "Tannarx, zavod narxi va foydani ko'rish", group: "Pul" },
  { key: "money.view", label: "Kassa va to'lovlarni ko'rish", group: "Pul" },
  { key: "money.edit", label: "To'lov kiritish", group: "Pul" },
  { key: "factories.view", label: "Zavodlarni ko'rish", group: "Zavodlar" },
  { key: "factories.edit", label: "Zavod va mahsulotlarni tahrirlash", group: "Zavodlar" },
  { key: "stock.edit", label: "Omborda kirim, chiqim, rezerv va inventarizatsiya", group: "Zavodlar" },
  { key: "deliveries.view_all", label: "Barcha yetkazishlarni ko'rish", group: "Yetkazish" },
  { key: "deliveries.edit", label: "Yetkazishni rejalash", group: "Yetkazish" },
  { key: "team.manage", label: "Xodimlar va ruxsatlarni boshqarish", group: "Jamoa" },
  { key: "log.view", label: "Harakatlar jurnalini ko'rish", group: "Jamoa" },
  { key: "reports.view", label: "Hisobotlarni ko'rish", group: "Jamoa" },
] as const;

export type Permission = (typeof PERMISSIONS)[number]["key"];

/** Bu ruxsatlar pulga yoki tannarxga eshik ochadi — UI'da ogohlantirish bilan ko'rsatiladi. */
export const SENSITIVE: Permission[] = ["costs.view", "team.manage", "log.view", "reports.view"];

export const ROLE_LABELS: Record<Role, string> = {
  owner: "Egasi",
  director: "Direktor",
  sales: "Sotuv menejeri",
  marketing: "Marketing rahbari",
  coordinator: "Buyurtma koordinatori",
  cashier: "Kassir / hisobchi",
  warehouse: "Omborchi",
  driver: "Haydovchi",
};

/** Lavozim tanlanganda taklif qilinadigan ruxsatlar. Egasi tasdiqlaydi yoki o'zgartiradi. */
export const ROLE_PRESETS: Record<Exclude<Role, "owner">, Permission[]> = {
  // Direktor: kundalik boshqaruv; jamoa va jurnal — faqat egasi qaror qiladi
  director: [
    "leads.view_all",
    "leads.edit",
    "orders.view_all",
    "orders.edit",
    "production.edit",
    "money.view",
    "factories.view",
    "deliveries.view_all",
    "deliveries.edit",
    "reports.view",
  ],
  sales: ["leads.edit", "orders.edit", "money.view", "money.edit"],
  // Marketing: lidlar va voronka hisoboti; pul va tannarx yo'q
  marketing: ["leads.view_all", "reports.view"],
  coordinator: [
    "orders.view_all",
    "production.edit",
    "factories.view",
    "deliveries.view_all",
    "deliveries.edit",
  ],
  cashier: ["orders.view_all", "money.view", "money.edit"],
  warehouse: ["stock.edit", "factories.view", "orders.view_all"],
  driver: [],
};

export function can(
  member: { role: Role; permissions: string[] } | null | undefined,
  perm: Permission,
): boolean {
  if (!member) return false;
  return member.role === "owner" || member.permissions.includes(perm);
}
