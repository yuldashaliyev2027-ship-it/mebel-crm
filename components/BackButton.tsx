"use client";

import { usePathname, useRouter } from "next/navigation";

/** Yuqori sahifa: /buyurtmalar/123/tahrir → /buyurtmalar/123 */
export function parentPath(path: string): string {
  const parts = path.split("/").filter(Boolean);
  parts.pop();
  return "/" + parts.join("/");
}

/**
 * Orqaga: brauzer tarixi bo'lsa — oldingi sahifa, bo'lmasa (havola orqali to'g'ridan-to'g'ri kirilgan) —
 * yuqori bo'limga.
 */
export function useGoBack() {
  const router = useRouter();
  const pathname = usePathname();
  return () => {
    const sameSite = typeof document !== "undefined" && document.referrer.startsWith(window.location.origin);
    if (sameSite && window.history.length > 1) router.back();
    else router.push(parentPath(pathname));
  };
}

export function BackButton({ className = "", dark = false }: { className?: string; dark?: boolean }) {
  const pathname = usePathname();
  const goBack = useGoBack();
  if (pathname === "/") return null;
  return (
    <button
      type="button"
      onClick={goBack}
      className={`inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-sm font-medium ${
        dark ? "text-white hover:bg-white/10" : "text-slate-600 hover:bg-slate-200/70 hover:text-slate-900"
      } ${className}`}
      aria-label="Orqaga"
    >
      <span aria-hidden className="text-lg leading-none">←</span>
      <span>Orqaga</span>
    </button>
  );
}
