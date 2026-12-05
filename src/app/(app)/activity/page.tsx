import { Search } from "lucide-react";
import Link from "next/link";
import { withParams } from "@/components/app/list-tools";
import { Button, Card, PageHeader } from "@/components/ui";
import { ActivityQuery, listActivity, moduleName, type ActivityRow } from "@/features/activity/service";
import { activityLockReady, activityOwnerName, isActivityUnlocked } from "@/features/activity/lock";
import { requirePermission } from "@/lib/dal";
import { ActivityGate, RelockOnLeave } from "./gate";

export const metadata = { title: "Activity log · CareLink" };

/**
 * Activity log — every login, change, print, WhatsApp send and export, newest first.
 * Shown like a terminal: "$ who · action · record", then the result (green ok / amber
 * not allowed / red failed) and what changed. The side panel filters by module.
 */

const TZ = "Asia/Colombo";
const time = (d: Date) => new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }).format(d);
const dayKey = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(d);
const dayLabel = (d: Date) => new Intl.DateTimeFormat("en-GB", { timeZone: TZ, weekday: "long", day: "numeric", month: "short", year: "numeric" }).format(d);
const shortDate = (iso: string) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));

/**
 * Green halftone dots (like a printed photo): the frame mixes a fine and a coarse dot grid
 * over a pale green wash, so the dots look denser in some places; inside the terminal the
 * dots are very faint so the log stays easy to read.
 */
const HALFTONE_FRAME: React.CSSProperties = {
  backgroundColor: "#e9f3ec",
  backgroundImage: [
    "radial-gradient(circle, rgba(46,160,67,0.30) 1.1px, transparent 1.6px)",
    "radial-gradient(circle, rgba(46,160,67,0.16) 1.6px, transparent 2.2px)",
    "radial-gradient(120% 90% at 15% 10%, rgba(126,226,168,0.35), transparent 60%)",
    "radial-gradient(90% 80% at 90% 95%, rgba(63,185,80,0.22), transparent 60%)",
  ].join(", "),
  backgroundSize: "6px 6px, 11px 11px, 100% 100%, 100% 100%",
  backgroundPosition: "0 0, 3px 3px, 0 0, 0 0",
};
const TERMINAL_DOTS: React.CSSProperties = {
  backgroundImage: "radial-gradient(circle, rgba(126,226,168,0.07) 1px, transparent 1.5px)",
  backgroundSize: "7px 7px",
};

const RESULT_STYLE = {
  ok: "text-[#7ee2a8]",
  denied: "text-[#f2cc60]",
  failed: "text-[#ff7b72]",
} as const;

export default async function ActivityPage({ searchParams }: PageProps<"/activity">) {
  const user = await requirePermission("activity.view");

  // Locked: only the dot-matrix password screen is sent — no log data.
  if (!(await isActivityUnlocked(user))) {
    return (
      <div>
        <PageHeader title="Activity log" subtitle="Locked — enter the Activity Log password" />
        <div className="rounded-[28px] p-2.5 sm:p-4" style={HALFTONE_FRAME}>
          <section
            className="overflow-hidden rounded-3xl border border-[#1f242c] bg-[#0d1117] shadow-[0_30px_60px_-30px_rgba(13,17,23,0.8)]"
            style={TERMINAL_DOTS}
          >
            <header className="border-b border-[#1f242c] px-6 py-4 font-mono text-[15px] text-[#8b949e]">~/carelink/activity · locked</header>
            <ActivityGate owner={activityOwnerName()} ready={activityLockReady()} />
          </section>
        </div>
      </div>
    );
  }

  const raw = Object.fromEntries(Object.entries(await searchParams).filter(([, v]) => typeof v === "string")) as Record<string, string>;
  const parsed = ActivityQuery.safeParse(raw);
  const q = parsed.success ? parsed.data : ActivityQuery.parse({});
  const data = await listActivity(user, q);
  const { items, total, page, pageSize } = data.page;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const all = data.modules.reduce((a, m) => a + m.count, 0);
  const path = `~/carelink/activity${q.module ? `/${q.module}` : ""}`;

  return (
    <div>
      <RelockOnLeave />
      <PageHeader title="Activity log" subtitle="Who did what, in which module — logins, changes, prints, WhatsApp sends and exports" />

      <Card strong className="mb-4">
        <form action="/activity" className="flex flex-wrap items-center gap-2 px-4 py-3">
          {q.module && <input type="hidden" name="module" value={q.module} />}
          <div className="relative">
            <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
            <input name="q" defaultValue={raw.q} placeholder="Booking, employee, e-mail, IP…" className="field w-60 py-1.5 pl-8" />
          </div>
          <select name="userId" defaultValue={raw.userId ?? ""} className="field w-auto py-1.5" title="User">
            <option value="">All users</option>
            {data.users.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </select>
          <select name="result" defaultValue={raw.result ?? ""} className="field w-auto py-1.5" title="Result">
            <option value="">All results</option>
            <option value="ok">OK</option>
            <option value="failed">Failed</option>
            <option value="denied">Not allowed</option>
          </select>
          <input type="date" name="from" defaultValue={data.period.from} className="field w-auto py-1.5" title="From" />
          <input type="date" name="to" defaultValue={data.period.to} className="field w-auto py-1.5" title="To" />
          <Button size="sm" variant="secondary">
            Filter
          </Button>
          {(raw.q || raw.userId || raw.result || raw.from || raw.to || raw.module) && (
            <Link href="/activity" className="text-xs font-medium text-accent hover:underline">
              Clear
            </Link>
          )}
        </form>
      </Card>

      {/* the terminal, on a soft green halftone frame */}
      <div className="rounded-[28px] p-2.5 sm:p-4" style={HALFTONE_FRAME}>
        <section
          className="overflow-hidden rounded-3xl border border-[#1f242c] bg-[#0d1117] font-mono text-[13px] text-[#e6edf3] shadow-[0_30px_60px_-30px_rgba(13,17,23,0.8)]"
          style={TERMINAL_DOTS}
        >
          <header className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1f242c] px-6 py-4">
            <span className="text-[15px] text-[#8b949e]">{path}</span>
            <span className="text-[13px] text-[#8b949e]">
              carelink-log · {total} event{total === 1 ? "" : "s"} · {shortDate(data.period.from)} – {shortDate(data.period.to)}
            </span>
          </header>

          <div className="grid grid-cols-[minmax(0,1fr)] lg:grid-cols-[minmax(0,1fr)_270px]">
            {/* log lines */}
            <div className="min-h-[320px] px-6 py-5">
              {items.length === 0 ? (
                <div className="text-[#6e7681]">
                  <span className="text-[#7ee2a8]">$</span> carelink log --from {data.period.from} --to {data.period.to}
                  <div className="mt-2 pl-5">no activity in this period</div>
                </div>
              ) : (
                <Lines items={items} />
              )}

              {pages > 1 && (
                <nav className="mt-6 flex items-center justify-between border-t border-[#1f242c] pt-4 text-[12px] text-[#8b949e]">
                  <span>
                    {(page - 1) * pageSize + 1}–{Math.min(total, page * pageSize)} of {total}
                  </span>
                  <span className="flex gap-2">
                    <PageLink href={withParams("/activity", raw, { page: page - 1 })} disabled={page <= 1}>
                      ← newer
                    </PageLink>
                    <span className="px-1">
                      {page} / {pages}
                    </span>
                    <PageLink href={withParams("/activity", raw, { page: page + 1 })} disabled={page >= pages}>
                      older →
                    </PageLink>
                  </span>
                </nav>
              )}
            </div>

            {/* side panel: modules */}
            <aside className="order-first border-b border-[#1f242c] px-6 py-5 lg:order-last lg:border-b-0 lg:border-l">
              <h2 className="mb-3 text-[12px] tracking-[0.18em] text-[#8b949e] lg:mb-4">MODULES</h2>
              <div className="flex gap-1 overflow-x-auto pb-1 lg:block lg:overflow-visible lg:pb-0">
                <ModuleLink
                  href={withParams("/activity", raw, { module: undefined, page: undefined })}
                  active={!q.module}
                  name="all modules/"
                  note={`${all} event${all === 1 ? "" : "s"}`}
                />
                <div className="contents lg:mt-1 lg:block lg:space-y-1 lg:pl-4">
                  {data.modules.map((m) => (
                    <ModuleLink
                      key={m.module}
                      href={withParams("/activity", raw, { module: m.module, page: undefined })}
                      active={q.module === m.module}
                      name={m.module}
                      note={`${m.name} · ${m.count}${m.failed ? ` · ${m.failed} not ok` : ""}`}
                    />
                  ))}
                </div>
              </div>
              <div className="mt-6 hidden space-y-1 text-[11.5px] text-[#6e7681] lg:block">
                <div>
                  <span className="text-[#7ee2a8]">■</span> ok <span className="ml-2 text-[#f2cc60]">■</span> not allowed{" "}
                  <span className="ml-2 text-[#ff7b72]">■</span> failed
                </div>
                <div>Times are Sri Lanka time.</div>
              </div>
            </aside>
          </div>
        </section>
      </div>
    </div>
  );
}

function Lines({ items }: { items: ActivityRow[] }) {
  const when = (r: ActivityRow) => (r.createdAt instanceof Date ? r.createdAt : new Date(r.createdAt));
  return (
    <ol className="space-y-4">
      {items.map((r, i) => {
        const d = when(r);
        const showDay = i === 0 || dayKey(when(items[i - 1])) !== dayKey(d);
        return (
          <li key={r.id}>
            {showDay && <div className="mb-3 mt-2 text-[12px] text-[#6e7681]"># {dayLabel(d)}</div>}
            <div className="flex flex-wrap items-baseline gap-x-2">
              <span className="text-[#7ee2a8]">$</span>
              <span className="font-semibold">{r.userName ?? r.userEmail ?? "unknown"}</span>
              <span className="text-[#8b949e]">{r.action}</span>
              {r.entityRef && <span className="break-all text-[#a5b4fc]">{r.entityRef}</span>}
              <span className="ml-auto text-[12px] text-[#6e7681]">{time(d)}</span>
            </div>
            <div className={`pl-5 ${RESULT_STYLE[r.result]}`}>
              {r.result === "denied" ? "WARN " : r.result === "failed" ? "FAIL " : ""}
              {r.summary}
              {r.error && r.result !== "ok" && <span className="text-[#8b949e]"> — {r.error}</span>}
            </div>
            {r.changes && r.changes.length > 0 && (
              <ul className="mt-0.5 space-y-0.5 pl-5 text-[12px]">
                {r.changes.map((c) => (
                  <li key={c.field} className="text-[#8b949e]">
                    {c.label}: <span className="text-[#ff7b72]/80">{c.from ?? "—"}</span> → <span className="text-[#7ee2a8]">{c.to ?? "—"}</span>
                  </li>
                ))}
              </ul>
            )}
            <div className="pl-5 text-[11.5px] text-[#6e7681]">
              {moduleName(r.module)}
              {r.branchName && ` · ${r.branchName}`}
              {r.ip && ` · ${r.ip}`}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

function ModuleLink({ href, active, name, note }: { href: string; active: boolean; name: string; note: string }) {
  return (
    <Link href={href} className="group block shrink-0 whitespace-nowrap rounded-lg px-2 py-1 transition hover:bg-white/5 lg:px-1">
      <div className="flex items-center gap-2.5">
        <span className={`h-2.5 w-2.5 rounded-[3px] ${active ? "bg-[#3fb950]" : "bg-[#484f58]"}`} />
        <span className={active ? "text-[#7ee2a8]" : "text-[#e6edf3]"}>{name}</span>
      </div>
      <div className="hidden pl-5 text-[11.5px] text-[#6e7681] lg:block">{note}</div>
    </Link>
  );
}

function PageLink({ href, disabled, children }: { href: string; disabled: boolean; children: React.ReactNode }) {
  if (disabled) return <span className="rounded-md px-2 py-1 opacity-40">{children}</span>;
  return (
    <Link href={href} className="rounded-md px-2 py-1 text-[#e6edf3] transition hover:bg-white/10">
      {children}
    </Link>
  );
}
