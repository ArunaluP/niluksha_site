import { ArrowDownRight, ArrowUpRight, Grid3x3, Minus, TrendingUp } from "lucide-react";
import { cn, money } from "@/components/ui";

const ACCENT = "#6658f5";
const shortDate = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const monthName = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" });

/** A round top for the y axis: 1, 2, 5, 10, 20, 50 … */
function niceMax(v: number) {
  if (v <= 4) return Math.max(1, v);
  const p = 10 ** Math.floor(Math.log10(v));
  return [1, 2, 2.5, 5, 10].map((m) => m * p).find((m) => m >= v)!;
}

function Change({ now, before }: { now: number; before: number }) {
  if (now === before)
    return (
      <span className="inline-flex items-center gap-1 text-xs text-muted">
        <Minus size={13} /> same as previous period
      </span>
    );
  const up = now > before;
  return (
    <span className={cn("inline-flex items-center gap-0.5 text-xs font-medium", up ? "text-emerald-600" : "text-rose-600")}>
      {up ? <ArrowUpRight size={14} /> : <ArrowDownRight size={14} />}
      {before === 0 ? "new" : `${Math.round((Math.abs(now - before) / before) * 100)}%`}
      <span className="ml-1 font-normal text-muted">vs previous period</span>
    </span>
  );
}

/**
 * "Sessions overview": value (with change) on top, then employees · sessions · hours,
 * then a smooth area line of finished sessions per day (per week for long periods).
 */
export function SessionsChart({
  totals,
  previous,
  bars,
  unit,
}: {
  totals: { employees: number; sessions: number; hours: number; value: string };
  previous: { value: string; from: string; to: string };
  bars: { key: string; from: string; to: string; count: number }[];
  unit: "day" | "week";
}) {
  const W = 640;
  const H = 190;
  const L = 30; // room for the y labels
  const B = 22; // room for the x labels
  const top = niceMax(Math.max(...bars.map((b) => b.count), 1));
  const x = (i: number) => L + (bars.length === 1 ? (W - L) / 2 : (i / (bars.length - 1)) * (W - L - 8));
  const y = (v: number) => 8 + (1 - v / top) * (H - B - 8);
  const pts = bars.map((b, i) => [x(i), y(b.count)] as const);
  let d = `M ${pts[0][0]} ${pts[0][1]}`;
  for (let i = 1; i < pts.length; i++) {
    const cx = (pts[i - 1][0] + pts[i][0]) / 2;
    d += ` C ${cx} ${pts[i - 1][1]}, ${cx} ${pts[i][1]}, ${pts[i][0]} ${pts[i][1]}`;
  }
  const ticks = [0, top / 2, top].map((v) => (Number.isInteger(v) ? v : Number(v.toFixed(1))));
  const every = Math.max(1, Math.ceil(bars.length / 6)); // ~6 date labels
  return (
    <div className="glass-strong break-inside-avoid p-5">
      <div className="flex items-center gap-2 text-[15px] font-semibold text-ink">
        <TrendingUp size={16} className="text-accent" /> Sessions overview
      </div>
      <div className="mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="text-3xl font-semibold tabular-nums text-ink">{money(totals.value)}</span>
        <span title={`Previous period ${shortDate(previous.from)} – ${shortDate(previous.to)}: ${money(previous.value)}`}>
          <Change now={Number(totals.value)} before={Number(previous.value)} />
        </span>
      </div>
      <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">
        <span>
          <b className="font-semibold text-ink">{totals.employees}</b> {totals.employees === 1 ? "employee worked" : "employees worked"}
        </span>
        <span>
          <b className="font-semibold text-emerald-700">{totals.sessions}</b> finished {totals.sessions === 1 ? "session" : "sessions"}
        </span>
        <span>
          <b className="font-semibold text-violet-700">{totals.hours} h</b> of care
        </span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="mt-3 h-auto w-full" aria-label={`Finished sessions per ${unit}`}>
        <defs>
          <linearGradient id="emp-area" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor={ACCENT} stopOpacity="0.28" />
            <stop offset="100%" stopColor={ACCENT} stopOpacity="0" />
          </linearGradient>
        </defs>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={L} x2={W} y1={y(t)} y2={y(t)} stroke="rgba(102,88,245,0.12)" strokeDasharray="3 4" vectorEffect="non-scaling-stroke" />
            <text x={L - 6} y={y(t) + 3} textAnchor="end" className="fill-slate-400 text-[12px]">
              {t}
            </text>
          </g>
        ))}
        <path d={`${d} L ${pts[pts.length - 1][0]} ${H - B} L ${pts[0][0]} ${H - B} Z`} fill="url(#emp-area)" />
        <path d={d} fill="none" stroke={ACCENT} strokeWidth="2.5" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        {bars.map((b, i) => (
          <g key={b.key}>
            {/* wide invisible hit area for the hover text */}
            <rect x={x(i) - (W - L) / bars.length / 2} y={0} width={(W - L) / bars.length} height={H - B} fill="transparent">
              <title>{`${b.from === b.to ? shortDate(b.from) : `${shortDate(b.from)} – ${shortDate(b.to)}`}: ${b.count} ${b.count === 1 ? "session" : "sessions"}`}</title>
            </rect>
            {b.count > 0 && <circle cx={x(i)} cy={y(b.count)} r="2.6" fill="#fff" stroke={ACCENT} strokeWidth="1.6" vectorEffect="non-scaling-stroke" />}
            {i % every === 0 && (
              <text x={x(i)} y={H - 6} textAnchor="middle" className="fill-slate-400 text-[12px]">
                {shortDate(b.from)}
              </text>
            )}
          </g>
        ))}
      </svg>
    </div>
  );
}

/** Heat colours: 0 = empty, then 5 steps of the system purple. */
const LEVELS = ["rgba(102,88,245,0.06)", "rgba(102,88,245,0.22)", "rgba(102,88,245,0.4)", "rgba(102,88,245,0.6)", "rgba(102,88,245,0.8)", "rgba(102,88,245,1)"];
const level = (v: number, max: number) => (v === 0 ? 0 : Math.min(5, Math.ceil((v / max) * 5)));

/** Branches × days / weeks / months: darker = more finished sessions. */
export function BranchMatrix({ matrix }: { matrix: { unit: "day" | "week" | "month"; cols: { from: string; to: string }[]; rows: { name: string; cells: number[]; total: number }[] } }) {
  const max = Math.max(1, ...matrix.rows.flatMap((r) => r.cells));
  const n = matrix.cols.length;
  const label = (c: { from: string }, i: number) => {
    if (matrix.unit === "month") return monthName(c.from);
    if (matrix.unit === "day") return n > 16 && i % 2 ? "" : String(Number(c.from.slice(8))); // day of month
    return shortDate(c.from);
  };
  return (
    <div className="glass-strong flex break-inside-avoid flex-col p-5">
      <div className="flex items-center gap-2 text-[15px] font-semibold text-ink">
        <Grid3x3 size={16} className="text-accent" /> Sessions by branch
      </div>
      <p className="text-xs text-muted">
        Finished sessions per {matrix.unit}
        {matrix.unit === "day" && matrix.cols.length > 0 ? ` (${monthName(matrix.cols[0].from)}${monthName(matrix.cols[0].from) !== monthName(matrix.cols[matrix.cols.length - 1].from) ? ` – ${monthName(matrix.cols[matrix.cols.length - 1].from)}` : ""})` : ""} · darker = more
      </p>
      {matrix.rows.length === 0 ? (
        <p className="py-12 text-center text-sm text-muted">No finished sessions in this period.</p>
      ) : (
        <>
          <div className="scroll-thin mt-3 max-h-[214px] overflow-y-auto pr-1">
            <div className="grid items-center gap-[3px]" style={{ gridTemplateColumns: `minmax(64px, 96px) repeat(${n}, minmax(0, 1fr))` }}>
              <span />
              {matrix.cols.map((c, i) => (
                <span key={c.from} className="overflow-hidden whitespace-nowrap text-center text-[9.5px] text-slate-400">
                  {label(c, i)}
                </span>
              ))}
              {matrix.rows.map((r) => (
                <div key={r.name} className="contents">
                  <span className="truncate pr-1 text-[11.5px] text-ink/80" title={`${r.name}: ${r.total} sessions`}>
                    {r.name}
                  </span>
                  {r.cells.map((v, i) => {
                    const c = matrix.cols[i];
                    return (
                      <span
                        key={c.from}
                        className="h-[22px] rounded-[4px] ring-1 ring-white/70"
                        style={{ background: LEVELS[level(v, max)] }}
                        title={`${r.name} · ${c.from === c.to ? shortDate(c.from) : `${shortDate(c.from)} – ${shortDate(c.to)}`}: ${v} ${v === 1 ? "session" : "sessions"}`}
                      />
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
          <div className="mt-auto flex items-center justify-end gap-1.5 pt-3 text-[11px] text-muted">
            Less
            {LEVELS.map((c) => (
              <span key={c} className="h-3 w-3 rounded-[3px] ring-1 ring-white/70" style={{ background: c }} />
            ))}
            More
          </div>
        </>
      )}
    </div>
  );
}
