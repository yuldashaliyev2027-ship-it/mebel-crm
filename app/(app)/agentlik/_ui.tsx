import Link from "next/link";
import { STAGES, STAGE_LABEL, type Stage } from "@/lib/agency/content";

export const TABS = [
  { href: "/agentlik", label: "CEO markazi" },
  { href: "/agentlik/vazifalar", label: "Topshiriqlar" },
  { href: "/agentlik/kampaniyalar", label: "Kampaniyalar" },
  { href: "/agentlik/kontent", label: "Kontent fabrikasi" },
  { href: "/agentlik/hisobotlar", label: "Hisobotlar" },
  { href: "/agentlik/jurnal", label: "Xatolar va audit" },
  { href: "/agentlik/integratsiyalar", label: "Integratsiyalar" },
];

export function AgencyHeader({ active, title, sub }: { active: string; title: string; sub?: string }) {
  return (
    <div className="mb-5 overflow-hidden rounded-2xl bg-emerald-900 text-white">
      <div className="px-5 pb-3 pt-5">
        <div className="text-xs font-semibold uppercase tracking-widest text-emerald-200">IBRAT AI AGENCY</div>
        <h1 className="mt-1 text-2xl font-bold">{title}</h1>
        {sub && <p className="mt-1 text-sm text-emerald-100">{sub}</p>}
      </div>
      <nav className="flex gap-1 overflow-x-auto bg-emerald-950/40 px-3 py-2 text-sm">
        {TABS.map((t) => (
          <Link
            key={t.href}
            href={t.href}
            className={`whitespace-nowrap rounded-lg px-3 py-1.5 ${active === t.href ? "bg-white font-semibold text-emerald-900" : "text-emerald-50 hover:bg-white/10"}`}
          >
            {t.label}
          </Link>
        ))}
      </nav>
    </div>
  );
}

const STATUS_STYLE: Record<string, string> = {
  BACKLOG: "bg-stone-100 text-stone-700",
  READY: "bg-sky-100 text-sky-800",
  IN_PROGRESS: "bg-amber-100 text-amber-800",
  REVIEW: "bg-violet-100 text-violet-800",
  APPROVAL: "bg-orange-100 text-orange-800",
  DONE: "bg-emerald-100 text-emerald-800",
  FAILED: "bg-rose-100 text-rose-800",
  BLOCKED: "bg-stone-300 text-stone-800",
  CANCELLED: "bg-stone-200 text-stone-500 line-through",
};
export const STATUS_LABEL: Record<string, string> = {
  BACKLOG: "Rejada", READY: "Tayyor", IN_PROGRESS: "Bajarilmoqda", REVIEW: "Sifat nazorati",
  APPROVAL: "Boss tasdig'i", DONE: "Bajarildi", FAILED: "Xato", BLOCKED: "Bloklangan", CANCELLED: "Bekor qilindi",
};
export const STATUSES = Object.keys(STATUS_LABEL);

export function StatusBadge({ s }: { s: string }) {
  return <span className={`inline-block rounded-md px-2 py-0.5 text-xs font-semibold ${STATUS_STYLE[s] ?? "bg-stone-100"}`}>{STATUS_LABEL[s] ?? s}</span>;
}

const AGENT_STATE_STYLE: Record<string, [string, string]> = {
  NOT_CONFIGURED: ["bg-stone-100 text-stone-600", "Ulanmagan"],
  CONFIGURED: ["bg-sky-100 text-sky-800", "Sozlangan"],
  MOCK_ONLY: ["bg-yellow-100 text-yellow-800", "Faqat mock"],
  READY_FOR_TEST: ["bg-yellow-100 text-yellow-900", "Test uchun tayyor"],
  READY: ["bg-emerald-100 text-emerald-800", "Tayyor"],
  RUNNING: ["bg-amber-100 text-amber-800", "Ishlayapti"],
  BLOCKED: ["bg-stone-300 text-stone-800", "Bloklangan"],
  FAILED: ["bg-rose-100 text-rose-800", "Xato"],
  DISABLED: ["bg-stone-200 text-stone-600", "O'chirilgan"],
};
export function AgentStateBadge({ s }: { s: string }) {
  const [cls, label] = AGENT_STATE_STYLE[s] ?? ["bg-stone-100", s];
  return <span title={s} className={`inline-block whitespace-nowrap rounded-md px-2 py-0.5 text-xs font-semibold ${cls}`}>{label}</span>;
}

export function Flash({ msg }: { msg?: string }) {
  if (!msg) return null;
  return <div className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2 text-sm text-emerald-900">{msg}</div>;
}

export const btnGreen = "inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-800 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-900 disabled:opacity-50";
export const card = "rounded-xl border border-stone-200 bg-white p-5";

export function fmtDate(s: string | null | undefined) {
  if (!s) return "—";
  const d = new Date(new Date(s).getTime() + 5 * 3_600_000).toISOString();
  return `${d.slice(8, 10)}.${d.slice(5, 7)} ${d.slice(11, 16)}`;
}

export function som(n: number | null | undefined) {
  if (n == null || !Number.isFinite(n)) return "Ma'lumot yo'q";
  return Math.round(n).toLocaleString("ru-RU").replace(/\u00a0/g, " ") + " so'm";
}
export function pct(n: number | null | undefined) {
  if (n == null || !Number.isFinite(n)) return "Ma'lumot yo'q";
  return (n * 100).toFixed(1).replace(".", ",") + "%";
}

const STAGE_STYLE: Partial<Record<Stage, string>> = {
  QC: "bg-violet-100 text-violet-800", APPROVAL: "bg-orange-100 text-orange-800", READY: "bg-emerald-100 text-emerald-800", ANALYTICS: "bg-sky-100 text-sky-800",
};
export function StageBadge({ s }: { s: Stage }) {
  return <span className={`inline-block whitespace-nowrap rounded-md px-2 py-0.5 text-xs font-semibold ${STAGE_STYLE[s] ?? "bg-stone-100 text-stone-700"}`}>{STAGES.indexOf(s) + 1}. {STAGE_LABEL[s]}</span>;
}

