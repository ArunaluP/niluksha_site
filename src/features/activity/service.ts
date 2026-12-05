import "server-only";
import { and, count, desc, eq, gte, inArray, isNotNull, like, lt, or, sql, type SQL } from "drizzle-orm";
import * as z from "zod";
import { db } from "@/db";
import { activityLogs, ACTIVITY_RESULTS, branches } from "@/db/schema";
import type { CurrentUser } from "@/lib/dal";
import { addDays, lkDayStartUtc, today } from "@/lib/dates";
import { branchesFor } from "@/lib/permissions";
import { isoDate, optText, pagination, pageParams, type Paged } from "@/lib/validation";

/** Modules in the order the Activity log lists them, with readable names. */
export const ACTIVITY_MODULES: Record<string, string> = {
  auth: "Login / logout",
  bookings: "Bookings",
  invoices: "Invoices",
  customers: "Customers",
  employees: "Employees",
  reports: "Reports & exports",
  hospitals: "Hospitals",
  branches: "Branches",
  packages: "Packages",
  users: "Users",
  roles: "Roles",
  settings: "Settings",
  activity: "Activity log",
};
export const moduleName = (m: string) => ACTIVITY_MODULES[m] ?? m.charAt(0).toUpperCase() + m.slice(1);

export const ActivityQuery = z.object({
  from: isoDate.optional(),
  to: isoDate.optional(),
  module: optText(30),
  userId: z.coerce.number().int().positive().optional(),
  result: z.enum(ACTIVITY_RESULTS).optional(),
  q: optText(100),
  ...pagination,
  pageSize: z.coerce.number().int().min(10).max(200).default(50),
});
export type ActivityFilters = z.infer<typeof ActivityQuery>;

/**
 * Who may see which rows: "all branches" → everything; otherwise only rows of those
 * branches (rows without a branch — logins, settings, customers — need "all branches").
 */
function scope(user: CurrentUser): SQL | undefined {
  const set = branchesFor(user, "activity.view");
  if (set === "all") return undefined;
  return set.length ? and(isNotNull(activityLogs.branchId), inArray(activityLogs.branchId, set)) : eq(activityLogs.id, -1);
}

/** Default period: the last 7 days (Sri Lanka dates). */
export function periodOf(q: ActivityFilters) {
  const to = q.to ?? today();
  const from = q.from ?? addDays(to, -6);
  return from <= to ? { from, to } : { from: to, to: from };
}

function filters(user: CurrentUser, q: ActivityFilters, opts: { withModule: boolean }) {
  const { from, to } = periodOf(q);
  const where: (SQL | undefined)[] = [
    scope(user),
    gte(activityLogs.createdAt, new Date(`${lkDayStartUtc(from).replace(" ", "T")}Z`)),
    lt(activityLogs.createdAt, new Date(`${lkDayStartUtc(addDays(to, 1)).replace(" ", "T")}Z`)),
  ];
  if (opts.withModule && q.module) where.push(eq(activityLogs.module, q.module));
  if (q.userId) where.push(eq(activityLogs.userId, q.userId));
  if (q.result) where.push(eq(activityLogs.result, q.result));
  if (q.q) {
    const s = `%${q.q}%`;
    where.push(
      or(
        like(activityLogs.summary, s),
        like(activityLogs.entityRef, s),
        like(activityLogs.userName, s),
        like(activityLogs.userEmail, s),
        like(activityLogs.ip, s),
      ),
    );
  }
  return and(...where);
}

export async function listActivity(user: CurrentUser, q: ActivityFilters) {
  const where = filters(user, q, { withModule: true });
  const [items, [{ total }], modules, people] = await Promise.all([
    db
      .select({
        id: activityLogs.id,
        createdAt: activityLogs.createdAt,
        userId: activityLogs.userId,
        userName: activityLogs.userName,
        userEmail: activityLogs.userEmail,
        module: activityLogs.module,
        action: activityLogs.action,
        result: activityLogs.result,
        summary: activityLogs.summary,
        entityType: activityLogs.entityType,
        entityId: activityLogs.entityId,
        entityRef: activityLogs.entityRef,
        changes: activityLogs.changes,
        error: activityLogs.error,
        branchName: branches.name,
        ip: activityLogs.ip,
      })
      .from(activityLogs)
      .leftJoin(branches, eq(branches.id, activityLogs.branchId))
      .where(where)
      .orderBy(desc(activityLogs.id))
      .limit(pageParams(q).limit)
      .offset(pageParams(q).offset),
    db.select({ total: count() }).from(activityLogs).where(where),
    // side panel: events per module (ignores the module filter so every module stays listed)
    db
      .select({ module: activityLogs.module, n: count(), failed: sql<number>`SUM(${activityLogs.result} <> 'ok')` })
      .from(activityLogs)
      .where(filters(user, q, { withModule: false }))
      .groupBy(activityLogs.module),
    // user filter: everyone who did something in the period
    db
      .selectDistinct({ id: activityLogs.userId, name: activityLogs.userName })
      .from(activityLogs)
      .where(and(filters(user, { ...q, userId: undefined }, { withModule: true }), isNotNull(activityLogs.userId)))
      .orderBy(activityLogs.userName)
      .limit(200),
  ]);

  const order = Object.keys(ACTIVITY_MODULES);
  return {
    period: periodOf(q),
    page: { items, total: Number(total), page: q.page, pageSize: q.pageSize } satisfies Paged<(typeof items)[number]>,
    modules: modules
      .map((m) => ({ module: m.module, name: moduleName(m.module), count: Number(m.n), failed: Number(m.failed) }))
      .sort((a, b) => (order.indexOf(a.module) + 1 || 99) - (order.indexOf(b.module) + 1 || 99)),
    users: people.filter((p): p is { id: number; name: string | null } => p.id !== null),
  };
}
export type ActivityRow = Awaited<ReturnType<typeof listActivity>>["page"]["items"][number];
