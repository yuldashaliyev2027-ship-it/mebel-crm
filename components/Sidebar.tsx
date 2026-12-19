"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { can, ROLE_LABELS, type Permission, type Role } from "@/lib/permissions";

type NavItem = {
  href: string;
  label: string;
  /** Bittasi bo'lsa yetarli. Bo'sh = hamma a'zo ko'radi. */
  anyOf?: Permission[];
  soon?: boolean;
};

const NAV: NavItem[] = [
  { href: "/", label: "Bosh sahifa" },
  { href: "/lidlar", label: "Lidlar", anyOf: ["leads.edit", "leads.view_all"] },
  { href: "/buyurtmalar", label: "Buyurtmalar", anyOf: ["orders.edit", "orders.view_all"] },
  { href: "/ishlab-chiqarish", label: "Ishlab chiqarish", anyOf: ["production.edit", "orders.view_all"] },
  { href: "/zavodlar", label: "Zavodlar", anyOf: ["factories.view", "factories.edit"] },
  { href: "/katalog", label: "Katalog" },
  { href: "/pul", label: "Pul", anyOf: ["money.view"] },
  { href: "/yetkazish", label: "Yetkazish", anyOf: ["deliveries.view_all", "deliveries.edit"] },
  { href: "/jamoa", label: "Jamoa", anyOf: ["team.manage"] },
  { href: "/hisobot", label: "Hisobot", anyOf: ["reports.view"] },
  { href: "/jurnal", label: "Harakatlar jurnali", anyOf: ["log.view"] },
];

export function Sidebar({
  companyName,
  member,
}: {
  companyName: string;
  member: { full_name: string; role: Role; permissions: string[] };
}) {
  const pathname = usePathname();
  // Haydovchi uchun "Yetkazish" har doim ko'rinadi (o'z yetkazishlari)
  const visible = NAV.filter(
    (i) =>
      !i.anyOf ||
      i.anyOf.some((p) => can(member, p)) ||
      (i.href === "/yetkazish" && member.role === "driver"),
  );

  return (
    <aside className="flex w-60 shrink-0 flex-col bg-sidebar text-slate-200">
      <div className="flex items-center gap-2 px-4 py-5">
        <div className="grid h-8 w-8 place-items-center rounded-lg bg-brand-600 text-sm font-bold text-white">
          M
        </div>
        <div className="min-w-0">
          <div className="truncate text-sm font-semibold text-white">{companyName}</div>
          <div className="text-xs text-slate-400">Mebel CRM</div>
        </div>
      </div>

      <nav className="flex-1 space-y-0.5 px-2">
        {visible.map((item) => {
          const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
          if (item.soon) {
            return (
              <span
                key={item.href}
                className="flex items-center justify-between rounded-lg px-3 py-2 text-sm text-slate-500"
                title="Keyingi haftalarda qo'shiladi"
              >
                {item.label}
                <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px]">tez kunda</span>
              </span>
            );
          }
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`block rounded-lg px-3 py-2 text-sm ${
                active ? "bg-white/10 font-medium text-white" : "hover:bg-white/5"
              }`}
            >
              {item.label}
            </Link>
          );
        })}
      </nav>

      <div className="border-t border-white/10 p-4">
        <Link href="/profil" className="block truncate text-sm font-medium text-white hover:underline">
          {member.full_name}
        </Link>
        <div className="mb-3 text-xs text-slate-400">{ROLE_LABELS[member.role]}</div>
        <form action="/chiqish" method="post">
          <button className="text-xs text-slate-400 hover:text-white">Chiqish</button>
        </form>
      </div>
    </aside>
  );
}
