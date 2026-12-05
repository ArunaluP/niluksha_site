import { Tabs, withParams } from "@/components/app/list-tools";
import { Button, Card, Select } from "@/components/ui";
import { addDays, today } from "@/lib/dates";

/** Today, yesterday, this week (Monday →), this month, last 30 / 90 days (Sri Lanka dates). */
export function periodPresets() {
  const t = today();
  const [y, m, d] = t.split("-").map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0 = Sunday
  return [
    { key: "today", label: "Today", from: t, to: t },
    { key: "yesterday", label: "Yesterday", from: addDays(t, -1), to: addDays(t, -1) },
    { key: "week", label: "This week", from: addDays(t, -((dow + 6) % 7)), to: t },
    { key: "month", label: "This month", from: `${t.slice(0, 8)}01`, to: t },
    { key: "30d", label: "Last 30 days", from: addDays(t, -29), to: t },
    { key: "90d", label: "Last 90 days", from: addDays(t, -89), to: t },
  ];
}

/** Period names allowed in ?period= (one per preset button). */
const PERIOD_KEYS = new Set(["today", "yesterday", "week", "month", "30d", "90d"]);
export function periodParam(value: string | undefined) {
  return value && PERIOD_KEYS.has(value) ? value : undefined;
}

/**
 * Which preset button is selected. The URL names the button (?period=month), because two presets
 * can cover the same dates (on the 1st, "This month" = "Today"; on Monday, "This week" = "Today").
 * Old links without ?period= fall back to matching the dates.
 */
export function activePeriod(
  presets: { key: string; from: string; to: string }[],
  q: { from?: string; to?: string; period?: string; custom?: boolean },
) {
  if (q.custom) return "custom";
  const named = presets.find((p) => p.key === q.period && p.from === q.from && p.to === q.to);
  return (named ?? presets.find((p) => p.from === q.from && p.to === q.to))?.key ?? "custom";
}

/**
 * Period tabs + custom dates + (Director) branch select, all as URL params,
 * so the page stays a server component and links can be shared.
 */
export function PeriodFilter({
  path,
  base,
  custom,
  branches,
}: {
  path: string;
  base: Record<string, string | undefined>;
  custom: boolean;
  branches?: { id: number; name: string }[];
}) {
  const presets = periodPresets();
  const active = activePeriod(presets, { from: base.from, to: base.to, period: base.period, custom });

  return (
    <Card strong className="no-print flex flex-wrap items-center justify-between gap-3 px-4 py-3">
      <Tabs
        items={[
          ...presets.map((p) => ({ href: withParams(path, base, { from: p.from, to: p.to, period: p.key, page: undefined, custom: undefined }), label: p.label, active: active === p.key })),
          { href: withParams(path, base, { custom: "1", period: undefined }), label: "Custom", active: active === "custom" },
        ]}
      />
      {(active === "custom" || branches) && (
        <form action={path} className="flex flex-wrap items-center gap-2">
          {active === "custom" ? (
            <>
              <input key="custom" type="hidden" name="custom" value="1" />
              <input key="from-date" type="date" name="from" defaultValue={base.from} max={today()} className="field w-auto py-1.5" aria-label="From date" />
              <span className="text-xs text-muted">to</span>
              <input key="to-date" type="date" name="to" defaultValue={base.to} max={today()} className="field w-auto py-1.5" aria-label="To date" />
            </>
          ) : (
            <>
              <input key="from-hidden" type="hidden" name="from" value={base.from} />
              <input key="to-hidden" type="hidden" name="to" value={base.to} />
              {base.period && <input key="period-hidden" type="hidden" name="period" value={base.period} />}
            </>
          )}
          {branches && (
            <Select name="branchId" defaultValue={base.branchId ?? ""} className="w-auto py-1.5" aria-label="Branch">
              <option value="">All branches</option>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </Select>
          )}
          <Button size="sm" variant="secondary">
            Apply
          </Button>
        </form>
      )}
    </Card>
  );
}
