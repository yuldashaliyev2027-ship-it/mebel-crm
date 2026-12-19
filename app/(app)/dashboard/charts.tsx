// Dashboard grafiklari — toza SVG, kutubxonasiz, serverda chiziladi.

export const PALETTE = ["#f97316", "#3b82f6", "#22c55e", "#eab308", "#a855f7", "#14b8a6", "#64748b"];

export function compact(n: number): string {
  const a = Math.abs(n);
  if (a >= 1e9) return (n / 1e9).toFixed(1).replace(/\.0$/, "") + " mlrd";
  if (a >= 1e6) return (n / 1e6).toFixed(1).replace(/\.0$/, "") + " mln";
  if (a >= 1e3) return Math.round(n / 1e3) + " ming";
  return String(Math.round(n));
}

/** Aylana ko'rsatkich (KPI kartasidagi halqa) */
export function Ring({ pct, color, label }: { pct: number; color: string; label: string }) {
  const r = 22;
  const c = 2 * Math.PI * r;
  const p = Math.max(0, Math.min(1, pct));
  return (
    <svg viewBox="0 0 56 56" className="h-14 w-14 shrink-0" aria-hidden>
      <circle cx="28" cy="28" r={r} fill="none" stroke="#1e293b" strokeWidth="6" />
      <circle
        cx="28" cy="28" r={r} fill="none" stroke={color} strokeWidth="6" strokeLinecap="round"
        strokeDasharray={`${c * p} ${c}`} transform="rotate(-90 28 28)"
      />
      <text x="28" y="32" textAnchor="middle" className="fill-white text-[11px] font-bold">{label}</text>
    </svg>
  );
}

/** Donut + o'rtadagi raqam */
export function Donut({
  parts,
  center,
  sub,
}: {
  parts: { label: string; value: number; color: string }[];
  center: string;
  sub: string;
}) {
  const total = parts.reduce((a, p) => a + p.value, 0);
  const r = 60;
  const c = 2 * Math.PI * r;
  let acc = 0;
  return (
    <svg viewBox="0 0 160 160" className="h-40 w-40 shrink-0" role="img" aria-label={`${center} ${sub}`}>
      <circle cx="80" cy="80" r={r} fill="none" stroke="#1e293b" strokeWidth="22" />
      {total > 0 &&
        parts.map((p) => {
          const len = (p.value / total) * c;
          const el = (
            <circle
              key={p.label} cx="80" cy="80" r={r} fill="none" stroke={p.color} strokeWidth="22"
              strokeDasharray={`${Math.max(0, len - 2)} ${c}`} strokeDashoffset={-acc} transform="rotate(-90 80 80)"
            />
          );
          acc += len;
          return el;
        })}
      <text x="80" y="80" textAnchor="middle" className="fill-white text-[26px] font-bold">{center}</text>
      <text x="80" y="100" textAnchor="middle" className="fill-slate-400 text-[11px]">{sub}</text>
    </svg>
  );
}

/** Gorizontal chiziqlar (lid manbalari) */
export function HBars({ rows }: { rows: { label: string; value: number; extra?: string; color: string }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="space-y-3">
      {rows.map((r) => (
        <li key={r.label} className="grid grid-cols-[88px_1fr_auto] items-center gap-3 text-xs">
          <span className="truncate text-slate-300">{r.label}</span>
          <span className="h-3 overflow-hidden rounded-full bg-slate-800">
            <span className="block h-full rounded-full" style={{ width: `${(r.value / max) * 100}%`, background: r.color }} />
          </span>
          <span className="w-20 text-right font-semibold text-white">
            {r.value}
            {r.extra && <span className="ml-1 font-normal text-slate-400">{r.extra}</span>}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Chiziqli + maydonli grafik (oylik tushum) */
export function AreaChart({
  points,
  labels,
  highlightLast = true,
}: {
  points: number[];
  labels: string[];
  highlightLast?: boolean;
}) {
  const W = 560, H = 200, L = 44, R = 12, T = 16, B = 26;
  const max = Math.max(1, ...points) * 1.15;
  const step = (W - L - R) / Math.max(1, points.length - 1);
  const x = (i: number) => L + i * step;
  const y = (v: number) => T + (H - T - B) * (1 - v / max);
  const line = points.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  const area = `${line} L${x(points.length - 1)},${H - B} L${x(0)},${H - B} Z`;
  const ticks = [0, 0.5, 1].map((f) => max * f);
  const last = points.length - 1;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label="Oylik grafik">
      <defs>
        <linearGradient id="area" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#f97316" stopOpacity="0.45" />
          <stop offset="1" stopColor="#f97316" stopOpacity="0" />
        </linearGradient>
      </defs>
      {ticks.map((t) => (
        <g key={t}>
          <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke="#1e293b" />
          <text x={L - 6} y={y(t) + 3} textAnchor="end" className="fill-slate-500 text-[10px]">{compact(t)}</text>
        </g>
      ))}
      <path d={area} fill="url(#area)" />
      <path d={line} fill="none" stroke="#f97316" strokeWidth="2.5" strokeLinejoin="round" />
      {points.map((v, i) => (
        <circle key={i} cx={x(i)} cy={y(v)} r={i === last && highlightLast ? 5 : 3} fill={i === last ? "#22c55e" : "#f97316"} />
      ))}
      {labels.map((l, i) => (
        <text key={l + i} x={x(i)} y={H - 8} textAnchor="middle" className="fill-slate-500 text-[10px]">{l}</text>
      ))}
    </svg>
  );
}

/** Ustunli grafik: lidlar va yutilganlar */
export function Columns({
  data,
}: {
  data: { label: string; a: number; b: number }[];
}) {
  const W = 320, H = 190, B = 24, T = 10;
  const max = Math.max(1, ...data.map((d) => d.a));
  const bw = (W - 10) / data.length;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label="Lidlar va yutilganlar">
      {data.map((d, i) => {
        const h1 = ((H - B - T) * d.a) / max;
        const h2 = ((H - B - T) * d.b) / max;
        const x = 5 + i * bw + bw * 0.18;
        const w = bw * 0.64;
        return (
          <g key={d.label + i}>
            <rect x={x} y={H - B - h1} width={w} height={h1} rx="3" fill="#3b82f6" opacity="0.85" />
            <rect x={x} y={H - B - h2} width={w} height={h2} rx="3" fill="#f97316" />
            {d.a > 0 && (
              <text x={x + w / 2} y={H - B - h1 - 3} textAnchor="middle" className="fill-slate-300 text-[9px]">{d.a}</text>
            )}
            <text x={x + w / 2} y={H - 8} textAnchor="middle" className="fill-slate-500 text-[9px]">{d.label}</text>
          </g>
        );
      })}
    </svg>
  );
}
