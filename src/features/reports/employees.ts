import "server-only";
import { and, asc, desc, eq, gte, lte, sql, type SQL } from "drizzle-orm";
import * as z from "zod";
import { db } from "@/db";
import { bookingDays, bookings, branches, customers, employees, hospitals, invoices, patients } from "@/db/schema";
import type { CurrentUser } from "@/lib/dal";
import { addDays, today } from "@/lib/dates";
import { NotFoundError } from "@/lib/errors";
import { allowedBranch, branchScope, canAccessBranch } from "@/lib/permissions";
import { id, isoDate, pagination } from "@/lib/validation";
import { daysBetween, periodLabel } from "./events";
import { MAX_REPORT_DAYS } from "./service";

/**
 * Employee report: who completed the most sessions in a period.
 *
 * "Completed" = the booking reached invoice_printed (the end of the flow).
 * Each DELIVERED day (booking_days) is one session, counted for the caregiver
 * who worked it, on its date: a 5-day booking = 5 sessions (2 + 3 when the
 * caregiver changed after day 2), and only days inside the period count
 * (hours and value too: days in the period x hours / price per day).
 * Ranking: most completed sessions first; a tie goes to whoever worked
 * most recently; then by name.
 *
 * Who sees what: the branches of the user's "Dashboard & reports" permission
 * (a branch filter is kept only if it's one of them).
 * The branch of a session is bookings.branch_id (copied from the employee
 * when they were assigned), so moving an employee later doesn't move history.
 */

// ======================================================================= query
export const EmployeeReportQuery = z
  .object({
    from: isoDate.optional(),
    to: isoDate.optional(),
    branchId: id.optional(), // kept only if the user's report branches include it
    page: pagination.page,
    pageSize: z.coerce.number().int().min(1).max(100).default(50),
  })
  .transform((q, ctx) => {
    const t = today();
    const to = q.to ?? t;
    const from = q.from ?? `${to.slice(0, 8)}01`; // default: this month so far
    if (from > t || to > t) {
      ctx.addIssue({ code: "custom", path: [to > t ? "to" : "from"], message: `Dates can't be in the future (today is ${t}).` });
      return z.NEVER;
    }
    if (from > to) {
      ctx.addIssue({ code: "custom", path: ["from"], message: "The start date must be on or before the end date." });
      return z.NEVER;
    }
    if (daysBetween(from, to) + 1 > MAX_REPORT_DAYS) {
      ctx.addIssue({ code: "custom", path: ["to"], message: `The period can be at most ${MAX_REPORT_DAYS} days.` });
      return z.NEVER;
    }
    return { ...q, from, to };
  });

export type EmployeeReportQueryInput = z.infer<typeof EmployeeReportQuery>;

/** Completed bookings this user may see (the days come from booking_days, see workIn). */
function completedWhere(user: CurrentUser, q: EmployeeReportQueryInput, extra?: SQL): SQL {
  const branchId = allowedBranch(user, "reports.view", q.branchId);
  return and(
    eq(bookings.status, "invoice_printed"),
    branchScope(user, "reports.view", bookings.branchId),
    branchId ? eq(bookings.branchId, branchId) : undefined,
    extra,
  )!;
}

/**
 * Days worked in the period, per booking and caregiver:
 * { bookingId, employeeId, n (days), lastDay }. A caregiver change splits a booking in two rows.
 */
function workIn(q: EmployeeReportQueryInput) {
  return db
    .select({
      bookingId: bookingDays.bookingId,
      employeeId: bookingDays.employeeId,
      n: sql<number>`COUNT(*)`.mapWith(Number).as("n"),
      lastDay: sql<string>`MAX(${bookingDays.serviceDate})`.as("last_day"),
    })
    .from(bookingDays)
    .where(and(gte(bookingDays.serviceDate, q.from), lte(bookingDays.serviceDate, q.to)))
    .groupBy(bookingDays.bookingId, bookingDays.employeeId)
    .as("work");
}

/** Finished sessions per day (for the charts). */
async function perDayCounts(user: CurrentUser, q: EmployeeReportQueryInput, employeeId?: number) {
  const rows = await db
    .select({ day: bookingDays.serviceDate, n: sql<number>`COUNT(*)`.mapWith(Number) })
    .from(bookingDays)
    .innerJoin(bookings, eq(bookings.id, bookingDays.bookingId))
    .where(
      and(
        completedWhere(user, q, employeeId ? eq(bookingDays.employeeId, employeeId) : undefined),
        gte(bookingDays.serviceDate, q.from),
        lte(bookingDays.serviceDate, q.to),
      ),
    )
    .groupBy(bookingDays.serviceDate);
  return new Map(rows.map((r) => [String(r.day).slice(0, 10), r.n]));
}

/** Sessions, hours, value and employees for a period (the graph's header + "vs previous"). */
async function periodTotals(user: CurrentUser, q: EmployeeReportQueryInput) {
  const work = workIn(q);
  const [t] = await db
    .select({
      sessions: sql<number>`COALESCE(SUM(${work.n}), 0)`.mapWith(Number),
      hours: sql<number>`COALESCE(SUM(${work.n} * ${bookings.durationHours}), 0)`.mapWith(Number),
      value: sql<string>`COALESCE(SUM(${work.n} * ${bookings.rate}), 0)`,
      employees: sql<number>`COUNT(DISTINCT ${work.employeeId})`.mapWith(Number),
    })
    .from(work)
    .innerJoin(bookings, eq(bookings.id, work.bookingId))
    .where(completedWhere(user, q));
  return t;
}

/** Matrix columns: up to 31 days → days; up to 92 → Monday weeks; longer → months. */
function matrixColumns(from: string, to: string) {
  const days = daysBetween(from, to) + 1;
  if (days <= 31) return { unit: "day" as const, cols: Array.from({ length: days }, (_, i) => addDays(from, i)).map((d) => ({ from: d, to: d })) };
  if (days <= 92) return { unit: "week" as const, cols: buckets(from, to, new Map()).map((b) => ({ from: b.from, to: b.to })) };
  const cols: { from: string; to: string }[] = [];
  let start = from;
  while (start <= to) {
    const [y, m] = start.split("-").map(Number);
    const monthEnd = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
    cols.push({ from: start, to: monthEnd > to ? to : monthEnd });
    start = addDays(monthEnd, 1);
  }
  return { unit: "month" as const, cols };
}

/** Finished sessions per branch per column (rows = branches with sessions, busiest first). */
async function branchMatrix(user: CurrentUser, q: EmployeeReportQueryInput) {
  const rows = await db
    .select({ branchId: bookings.branchId, branchName: branches.name, day: bookingDays.serviceDate, n: sql<number>`COUNT(*)`.mapWith(Number) })
    .from(bookingDays)
    .innerJoin(bookings, eq(bookings.id, bookingDays.bookingId))
    .leftJoin(branches, eq(branches.id, bookings.branchId))
    .where(and(completedWhere(user, q), gte(bookingDays.serviceDate, q.from), lte(bookingDays.serviceDate, q.to)))
    .groupBy(bookings.branchId, branches.name, bookingDays.serviceDate);
  const { unit, cols } = matrixColumns(q.from, q.to);
  const col = (day: string) => cols.findIndex((c) => day >= c.from && day <= c.to);
  const byBranch = new Map<string, { name: string; cells: number[]; total: number }>();
  for (const r of rows) {
    const key = String(r.branchId ?? "none");
    const b = byBranch.get(key) ?? { name: r.branchName ?? "No branch", cells: new Array<number>(cols.length).fill(0), total: 0 };
    const i = col(String(r.day).slice(0, 10));
    if (i >= 0) b.cells[i] += r.n;
    b.total += r.n;
    byBranch.set(key, b);
  }
  return { unit, cols, rows: [...byBranch.values()].sort((a, b) => b.total - a.total || a.name.localeCompare(b.name)) };
}

// ======================================================================= ranking
export async function getEmployeeRanking(user: CurrentUser, q: EmployeeReportQueryInput, opts: { all?: boolean } = {}) {
  const where = completedWhere(user, q);
  const work = workIn(q);
  const sessions = sql<number>`COALESCE(SUM(${work.n}), 0)`.mapWith(Number);
  const lastWorked = sql<string>`MAX(${work.lastDay})`;

  const rows = await db
    .select({
      employeeId: employees.id,
      empNo: employees.empNo,
      fullName: employees.fullName,
      designation: employees.designation,
      status: employees.status,
      branchName: sql<string>`MIN(${branches.name})`, // branch of the sessions (one per employee in practice)
      sessions,
      daysWorked: sessions, // one booking per caregiver per day, so days worked = sessions
      hours: sql<number>`COALESCE(SUM(${work.n} * ${bookings.durationHours}), 0)`.mapWith(Number),
      value: sql<string>`COALESCE(SUM(${work.n} * ${bookings.rate}), 0)`,
      lastWorked,
    })
    .from(work)
    .innerJoin(bookings, eq(bookings.id, work.bookingId))
    .innerJoin(employees, eq(employees.id, work.employeeId))
    .leftJoin(branches, eq(branches.id, bookings.branchId))
    .where(where)
    .groupBy(employees.id, employees.empNo, employees.fullName, employees.designation, employees.status)
    .orderBy(desc(sessions), desc(lastWorked), asc(employees.fullName));

  // Finished sessions per day (all employees in the list) for the chart; the period
  // just before (same length) for "vs previous"; branch x time matrix.
  const days = daysBetween(q.from, q.to) + 1;
  const prevQ = { ...q, from: addDays(q.from, -days), to: addDays(q.from, -1) };
  const [perDay, previous, matrix] = await Promise.all([perDayCounts(user, q), periodTotals(user, prevQ), branchMatrix(user, q)]);

  const totals = rows.reduce(
    (t, r) => ({ sessions: t.sessions + r.sessions, hours: t.hours + r.hours, value: t.value + Number(r.value) }),
    { sessions: 0, hours: 0, value: 0 },
  );

  // Rank: same number of sessions AND same last day = same rank (1, 2, 2, 4 …)
  let rank = 0;
  const ranked = rows.map((r, i) => {
    const prev = rows[i - 1];
    if (!prev || prev.sessions !== r.sessions || String(prev.lastWorked) !== String(r.lastWorked)) rank = i + 1;
    return { ...r, lastWorked: String(r.lastWorked).slice(0, 10), rank };
  });

  const start = opts.all ? 0 : (q.page - 1) * q.pageSize;
  const size = opts.all ? ranked.length : q.pageSize;
  return {
    period: { from: q.from, to: q.to, label: periodLabel(q.from, q.to) },
    totals: { ...totals, employees: rows.length, value: totals.value.toFixed(2) },
    previous: { from: prevQ.from, to: prevQ.to, ...previous },
    matrix,
    chart: { unit: daysBetween(q.from, q.to) + 1 <= 62 ? ("day" as const) : ("week" as const), bars: buckets(q.from, q.to, perDay) },
    items: ranked.slice(start, start + size),
    total: ranked.length,
    page: opts.all ? 1 : q.page,
    pageSize: size,
  };
}

export type EmployeeRanking = Awaited<ReturnType<typeof getEmployeeRanking>>;

// ======================================================================= one employee
/** Daily (≤ 62 days) or weekly (Monday-based) buckets for the bar chart, zero-filled. */
function buckets(from: string, to: string, perDay: Map<string, number>) {
  const days = daysBetween(from, to) + 1;
  if (days <= 62) {
    return Array.from({ length: days }, (_, i) => {
      const d = addDays(from, i);
      return { key: d, from: d, to: d, count: perDay.get(d) ?? 0 };
    });
  }
  const out: { key: string; from: string; to: string; count: number }[] = [];
  const [y, m, dd] = from.split("-").map(Number);
  const dow = new Date(Date.UTC(y, m - 1, dd)).getUTCDay();
  let start = addDays(from, -((dow + 6) % 7)); // Monday of the first week
  while (start <= to) {
    const end = addDays(start, 6);
    let count = 0;
    for (let i = 0; i < 7; i++) count += perDay.get(addDays(start, i)) ?? 0;
    out.push({ key: start, from: start < from ? from : start, to: end > to ? to : end, count });
    start = addDays(start, 7);
  }
  return out;
}

export async function getEmployeeSessions(user: CurrentUser, empNo: string, q: EmployeeReportQueryInput) {
  const [emp] = await db
    .select({
      id: employees.id,
      empNo: employees.empNo,
      fullName: employees.fullName,
      designation: employees.designation,
      status: employees.status,
      phone: employees.phone,
      branchId: employees.branchId,
      branchName: branches.name,
    })
    .from(employees)
    .innerJoin(branches, eq(branches.id, employees.branchId))
    .where(eq(employees.empNo, empNo));
  if (!emp) throw new NotFoundError("Employee");

  const work = workIn(q);
  const where = completedWhere(user, q, eq(work.employeeId, emp.id));
  const sessions = await db
    .select({
      id: bookings.id,
      bookingNo: bookings.bookingNo,
      serviceDate: bookings.serviceDate,
      days: bookings.days,
      endDate: bookings.endDate,
      daysInPeriod: sql<number>`${work.n}`.mapWith(Number),
      startTime: bookings.startTime,
      packageName: bookings.packageName,
      durationHours: bookings.durationHours,
      rate: bookings.rate,
      locationType: bookings.locationType,
      hospitalName: hospitals.name,
      wardNo: bookings.wardNo,
      bedNo: bookings.bedNo,
      serviceAddress: bookings.serviceAddress,
      branchName: branches.name,
      customerName: customers.fullName,
      customerPhone: customers.phone,
      patientName: patients.fullName,
      invoiceId: invoices.id,
      invoiceNo: invoices.invoiceNo,
      printedAt: invoices.printedAt,
    })
    .from(work)
    .innerJoin(bookings, eq(bookings.id, work.bookingId))
    .innerJoin(customers, eq(customers.id, bookings.customerId))
    .innerJoin(patients, eq(patients.id, bookings.patientId))
    .leftJoin(hospitals, eq(hospitals.id, bookings.hospitalId))
    .leftJoin(branches, eq(branches.id, bookings.branchId))
    .leftJoin(invoices, eq(invoices.bookingId, bookings.id))
    .where(where)
    .orderBy(desc(bookings.serviceDate), desc(bookings.startTime));

  // Only employees of the user's report branches (or with sessions in them).
  if (!canAccessBranch(user, "reports.view", emp.branchId) && sessions.length === 0) {
    throw new NotFoundError("Employee");
  }

  const perDay = await perDayCounts(user, q, emp.id);
  const chart = buckets(q.from, q.to, perDay);

  return {
    employee: emp,
    period: { from: q.from, to: q.to, label: periodLabel(q.from, q.to) },
    totals: {
      sessions: sessions.reduce((t, s) => t + s.daysInPeriod, 0),
      bookings: sessions.length,
      daysWorked: perDay.size,
      hours: sessions.reduce((t, s) => t + s.daysInPeriod * s.durationHours, 0),
      value: sessions.reduce((t, s) => t + s.daysInPeriod * Number(s.rate), 0).toFixed(2),
    },
    chart: { unit: daysBetween(q.from, q.to) + 1 <= 62 ? ("day" as const) : ("week" as const), bars: chart },
    sessions,
  };
}

export type EmployeeSessions = Awaited<ReturnType<typeof getEmployeeSessions>>;

/** Every finished session in the period (all employees in scope), newest first — for Excel. */
export async function listFinishedSessions(user: CurrentUser, q: EmployeeReportQueryInput) {
  const work = workIn(q);
  return db
    .select({
      serviceDate: bookings.serviceDate,
      days: bookings.days,
      endDate: bookings.endDate,
      daysInPeriod: sql<number>`${work.n}`.mapWith(Number),
      startTime: bookings.startTime,
      bookingNo: bookings.bookingNo,
      empNo: employees.empNo,
      employeeName: employees.fullName,
      designation: employees.designation,
      branchName: branches.name,
      customerName: customers.fullName,
      customerPhone: customers.phone,
      patientName: patients.fullName,
      packageName: bookings.packageName,
      durationHours: bookings.durationHours,
      locationType: bookings.locationType,
      hospitalName: hospitals.name,
      wardNo: bookings.wardNo,
      bedNo: bookings.bedNo,
      serviceAddress: bookings.serviceAddress,
      rate: bookings.rate,
      invoiceNo: invoices.invoiceNo,
      printedAt: invoices.printedAt,
    })
    .from(work)
    .innerJoin(bookings, eq(bookings.id, work.bookingId))
    .innerJoin(employees, eq(employees.id, work.employeeId))
    .innerJoin(customers, eq(customers.id, bookings.customerId))
    .innerJoin(patients, eq(patients.id, bookings.patientId))
    .leftJoin(hospitals, eq(hospitals.id, bookings.hospitalId))
    .leftJoin(branches, eq(branches.id, bookings.branchId))
    .leftJoin(invoices, eq(invoices.bookingId, bookings.id))
    .where(completedWhere(user, q))
    .orderBy(desc(bookings.serviceDate), asc(employees.fullName));
}
