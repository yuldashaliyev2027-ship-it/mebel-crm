"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { useGoBack } from "@/components/BackButton";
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
  { href: "/dashboard", label: "Dashboard", anyOf: ["reports.view"] },
  { href: "/lidlar", label: "Lidlar", anyOf: ["leads.edit", "leads.view_all"] },
  { href: "/mijozlar", label: "Mijozlar", anyOf: ["leads.edit", "orders.edit", "orders.view_all"] },
  { href: "/buyurtmalar", label: "Buyurtmalar", anyOf: ["orders.edit", "orders.view_all"] },
  { href: "/ishlab-chiqarish", label: "Ishlab chiqarish", anyOf: ["production.edit", "orders.view_all"] },
  { href: "/zavodlar", label: "Zavodlar", anyOf: ["factories.view", "factories.edit"] },
  { href: "/katalog", label: "Katalog" },
  { href: "/pul", label: "Pul", anyOf: ["money.view"] },
  { href: "/yetkazish", label: "Yetkazish", anyOf: ["deliveries.view_all", "deliveries.edit"] },
  { href: "/jamoa", label: "Jamoa", anyOf: ["team.manage"] },
  { href: "/hisobot", label: "Hisobot", anyOf: ["reports.view"] },
  { href: "/integratsiyalar", label: "Integratsiyalar", anyOf: ["team.manage"] },
  { href: "/agentlik", label: "🤖 AI Agentlik", anyOf: ["team.manage"] },
  { href: "/jurnal", label: "Harakatlar jurnali", anyOf: ["log.view"] },
  { href: "/sozlamalar", label: "⚙️ Sozlamalar", anyOf: ["team.manage"] },
];

export function Sidebar({
  companyName,
  member,
}: {
  companyName: string;
  member: { full_name: string; role: Role; permissions: string[] };
}) {
  const pathname = usePathname();
  // Telefonda menyu yashirin turadi, ☰ bosilganda chapdan chiqadi
  const [open, setOpen] = useState(false);
  const goBack = useGoBack();
  useEffect(() => setOpen(false), [pathname]);
  // Haydovchi uchun "Yetkazish" har doim ko'rinadi (o'z yetkazishlari)
  const visible = NAV.filter(
    (i) =>
      !i.anyOf ||
      i.anyOf.some((p) => can(member, p)) ||
      (i.href === "/yetkazish" && member.role === "driver"),
  );

  return (
    <>
      {/* Telefon: tepadagi panel */}
      <header className="fixed inset-x-0 top-0 z-30 flex h-14 items-center gap-3 bg-sidebar px-4 text-white md:hidden">
        <button
          type="button"
          aria-label="Menyuni ochish"
          className="-ml-1 grid h-10 w-10 place-items-center rounded-lg text-2xl hover:bg-white/10"
          onClick={() => setOpen(true)}
        >
          ☰
        </button>
        {pathname !== "/" && (
          <button
            type="button"
            aria-label="Orqaga"
            className="grid h-10 w-10 place-items-center rounded-lg text-2xl hover:bg-white/10"
            onClick={goBack}
          >
            ←
          </button>
        )}
        <span className="truncate font-semibold">{companyName}</span>
      </header>

      {open && (
        <div className="fixed inset-0 z-40 bg-black/40 md:hidden" aria-hidden="true" onClick={() => setOpen(false)} />
      )}

    <aside
      className={`fixed inset-y-0 left-0 z-50 flex w-64 flex-col bg-sidebar text-slate-200 transition-transform duration-200 md:sticky md:top-0 md:h-screen md:w-60 md:shrink-0 md:translate-x-0 ${
        open ? "translate-x-0" : "-translate-x-full"
      }`}
    >
      <div className="flex items-center gap-2 px-4 py-5">
        <div className="grid h-8 w-8 place-items-center rounded-lg bg-brand-600 text-sm font-bold text-white">
          M
        </div>
        <div className="min-w-0">
          <div className="truncate text-sm font-semibold text-white">{companyName}</div>
          <div className="text-xs text-slate-400">Mebel CRM</div>
        </div>
        <button
          type="button"
          aria-label="Menyuni yopish"
          className="ml-auto grid h-9 w-9 place-items-center rounded-lg text-xl text-slate-400 hover:bg-white/10 md:hidden"
          onClick={() => setOpen(false)}
        >
          ✕
        </button>
      </div>

      <nav className="flex-1 space-y-0.5 overflow-y-auto px-2">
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
    </>
  );
}
