import { ArrowDownRight, ArrowUpRight, BadgeCheck, Ban, Building2, FilePlus2, HeartHandshake, Minus, Package, PackageCheck, Printer, UserCheck, UserMinus, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { cn, money } from "@/components/ui";
import type { EventKey } from "@/features/reports/events";

/** One colour per step (system palette), used for the icon tile, the number and the line. */
export const STATE_CARDS: { key: EventKey; label: string; icon: LucideIcon; color: string; from: string; to: string }[] = [
  { key: "created", label: "New bookings", icon: FilePlus2, color: "#d97706", from: "#fbbf24", to: "#f59e0b" },
  { key: "confirmed", label: "Confirmed", icon: BadgeCheck, color: "#0284c7", from: "#38bdf8", to: "#0ea5e9" },
  { key: "ignored", label: "Ignored", icon: Ban, color: "#e11d48", from: "#fb7185", to: "#f43f5e" },
  { key: "assigned", label: "Assigned", icon: UserCheck, color: "#6658f5", from: "#8b7dff", to: "#6658f5" },
  { key: "unassigned", label: "Unassigned", icon: UserMinus, color: "#ea580c", from: "#fb923c", to: "#f97316" },
  { key: "started", label: "Care started", icon: HeartHandshake, color: "#0d9488", from: "#2dd4bf", to: "#14b8a6" },
  { key: "delivered", label: "Delivered", icon: PackageCheck, color: "#059669", from: "#34d399", to: "#10b981" },
  { key: "invoice_printed", label: "Invoices printed", icon: Printer, color: "#475569", from: "#94a3b8", to: "#64748b" },
];

/** Tiny area line, stretched to the card width. */
function Sparkline({ values, color, id }: { values: number[]; color: string; id: string }) {
  const W = 120;
  const H = 34;
  const max = Math.max(1, ...values);
  const pts = (values.length > 1 ? values : [values[0] ?? 0, values[0] ?? 0]).map((v, i, a) => [(i / (a.length - 1)) * W, H - 3 - (v / max) * (H - 8)] as const);
  // smooth curve through the points
  let d = `M ${pts[0][0]} ${pts[0][1]}`;
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1];
    const [x1, y1] = pts[i];
    const cx = (x0 + x1) / 2;
    d += ` C ${cx} ${y0}, ${cx} ${y1}, ${x1} ${y1}`;
  }
  return (
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="h-full min-h-9 w-full" aria-hidden>
      <defs>
        <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.28" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={`${d} L ${W} ${H} L 0 ${H} Z`} fill={`url(#${id})`} />
      <path d={d} fill="none" stroke={color} strokeWidth="1.8" vectorEffect="non-scaling-stroke" strokeLinecap="round" />
    </svg>
  );
}

function Change({ now, before, vs }: { now: number; before: number; vs: string }) {
  if (now === before)
    return (
      <span className="inline-flex flex-wrap items-center gap-x-1 text-muted">
        <span className="inline-flex items-center gap-0.5">
          <Minus size={12} /> same
        </span>
        <span>{vs}</span>
      </span>
    );
  const up = now > before;
  const text = before === 0 ? `+${now}` : `${Math.round((Math.abs(now - before) / before) * 100)}%`;
  return (
    <span className={cn("inline-flex flex-wrap items-center gap-x-1 font-medium", up ? "text-emerald-600" : "text-rose-600")}>
      <span className="inline-flex items-center">
        {up ? <ArrowUpRight size={13} /> : <ArrowDownRight size={13} />}
        {text}
      </span>
      <span className="font-normal text-muted">{vs}</span>
    </span>
  );
}

/** The 8 step cards: icon, number, daily line, change vs the period before. Click = filter the list. */
export function StateCards({
  counts,
  previous,
  series,
  active,
  hrefFor,
  vs,
}: {
  counts: Record<EventKey, number>;
  previous: Record<EventKey, number>;
  series: Record<EventKey, number[]>;
  active: EventKey | null;
  hrefFor: (key: EventKey) => string;
  vs: string;
}) {
  // "Assigned" includes reassigned (same as the list filter)
  const total = (c: Record<EventKey, number>, k: EventKey) => (k === "assigned" ? c.assigned + c.reassigned : c[k]);
  const line = (k: EventKey) => (k === "assigned" ? series.assigned.map((v, i) => v + series.reassigned[i]) : series[k]);
  return (
    <>
      {STATE_CARDS.map((c) => {
        const Icon = c.icon;
        const n = total(counts, c.key);
        const on = active === c.key;
        return (
          <Link
            key={c.key}
            href={hrefFor(c.key)}
            className={cn("glass group flex min-h-[200px] break-inside-avoid flex-col px-3 pb-2.5 pt-3 transition hover:bg-white/85", on && "bg-white/85 ring-2 ring-accent/70")}
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white shadow-sm" style={{ backgroundImage: `linear-gradient(135deg, ${c.from}, ${c.to})` }}>
              <Icon size={17} />
            </span>
            {/* centred; small enough that one-word names like "Unassigned" fit the narrow card */}
            <span className="mt-2 flex min-h-[26px] items-center justify-center text-center text-[10px] font-semibold leading-tight text-muted">{c.label}</span>
            <div className="mt-0.5 text-[26px] font-semibold leading-tight tabular-nums" style={{ color: c.color }}>
              {n}
            </div>
            {c.key === "assigned" && counts.reassigned > 0 && <div className="-mt-0.5 text-[10px] text-muted">incl. {counts.reassigned} reassigned</div>}
            {/* the line fills the space left in the (tall) card */}
            <div className="-mx-1 flex min-h-12 flex-1 pt-2 print:hidden">
              <Sparkline values={line(c.key)} color={c.color} id={`spark-${c.key}`} />
            </div>
            <div className="mt-0.5 truncate text-[11px]" title={`${total(previous, c.key)} ${vs}`}>
              <Change now={n} before={total(previous, c.key)} vs="vs prev." />
            </div>
          </Link>
        );
      })}
    </>
  );
}

const SLICE_COLORS = ["#6658f5", "#0ea5e9", "#10b981", "#f59e0b", "#f43f5e", "#14b8a6", "#8b5cf6", "#f97316", "#64748b"];

/** "Rs. 22,500" / "Rs. 1.25M": short enough for the middle of the ring. */
function shortMoney(v: number) {
  if (v >= 1_000_000) return `Rs. ${(v / 1_000_000).toFixed(v >= 10_000_000 ? 1 : 2).replace(/\.?0+$/, "")}M`;
  return `Rs. ${Math.round(v).toLocaleString("en-LK")}`;
}

/** Donut of delivered sessions: total value + sessions inside the ring, list under it (scrolls when more than 5). */
export function DonutCard({
  title,
  subtitle,
  icon: Icon,
  items,
}: {
  title: string;
  subtitle: string;
  icon: LucideIcon;
  items: { label: string; sessions: number; value: string | number }[];
}) {
  const total = items.reduce((a, b) => a + b.sessions, 0);
  const totalValue = items.reduce((a, b) => a + Number(b.value), 0);
  const R = 52;
  const C = 2 * Math.PI * R;
  const GAP = items.length > 1 ? 3 : 0; // small gap between slices
  // where each slice starts on the ring
  const starts = items.map((_, i) => items.slice(0, i).reduce((a, b) => a + (b.sessions / total) * C, 0));
  const color = (i: number) => SLICE_COLORS[i % SLICE_COLORS.length];
  return (
    <div className="glass-strong col-span-2 flex min-h-[200px] break-inside-avoid flex-col px-4 pb-3 pt-3 sm:col-span-2 xl:col-span-1">
      <div className="flex items-start gap-2">
        <span className="mt-0.5 rounded-lg bg-accent-soft p-1.5 text-accent">
          <Icon size={14} />
        </span>
        <div className="min-w-0">
          <h2 className="truncate text-[13px] font-semibold text-ink">{title}</h2>
          <p className="truncate text-[11px] text-muted">{subtitle}</p>
        </div>
      </div>
      {total === 0 ? (
        <p className="m-auto py-6 text-center text-xs text-muted">No sessions delivered in this period.</p>
      ) : (
        <div className="mt-2 flex flex-1 flex-col items-center gap-2.5">
          <div className="relative h-[124px] w-[124px] shrink-0">
            <svg viewBox="0 0 140 140" className="h-full w-full -rotate-90">
              <circle cx="70" cy="70" r={R} fill="none" stroke="rgba(102,88,245,0.08)" strokeWidth="14" />
              {items.map((s, i) => {
                const dash = Math.max(0, (s.sessions / total) * C - GAP);
                return (
                  <circle
                    key={s.label + i}
                    cx="70"
                    cy="70"
                    r={R}
                    fill="none"
                    stroke={color(i)}
                    strokeWidth="14"
                    strokeLinecap={items.length > 1 ? "round" : "butt"}
                    strokeDasharray={`${dash} ${C - dash}`}
                    strokeDashoffset={-starts[i]}
                  >
                    <title>{`${s.label}: ${s.sessions} sessions · ${money(s.value)}`}</title>
                  </circle>
                );
              })}
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center" title={money(totalValue)}>
              <div className="px-3 text-[12.5px] font-semibold leading-tight tabular-nums text-ink">{shortMoney(totalValue)}</div>
              <div className="text-[11px] text-muted">
                {total} {total === 1 ? "session" : "sessions"}
              </div>
            </div>
          </div>
          {/* 5 rows fit; more scroll */}
          <ul className="scroll-thin max-h-[106px] w-full space-y-1 overflow-y-auto pr-1 print:max-h-none print:overflow-visible">
            {items.map((s, i) => (
              <li key={s.label + i} className="flex items-center gap-1.5 text-[12px]" title={`${s.label}: ${s.sessions} sessions · ${money(s.value)}`}>
                <span className="h-2 w-2 shrink-0 rounded-sm" style={{ background: color(i) }} />
                <span className="min-w-0 flex-1 truncate text-ink/85">{s.label}</span>
                <span className="tabular-nums text-ink/80">{s.sessions}</span>
                <span className="w-8 text-right text-[11px] tabular-nums text-muted">{Math.round((s.sessions / total) * 100)}%</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

export { Building2, Package };
