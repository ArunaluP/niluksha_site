import { inArray, isNull, or, sql, type SQL } from "drizzle-orm";
import type { MySqlColumn } from "drizzle-orm/mysql-core";
import { isPermission, isScoped, type Permission, type ScopedPermission } from "./permission-catalog";

export {
  ALL_PERMISSIONS,
  PERMISSION_GROUPS,
  PERMISSION_LABELS,
  isScoped,
  type Permission,
  type ScopedPermission,
} from "./permission-catalog";

/**
 * Who can do what. A user's role is a set of permissions (src/lib/permission-catalog.ts);
 * branch-aware permissions carry the branches they apply to. The DAL (dal.ts) resolves
 * them once per request into `user.access`:
 *   - Super Admin            → every permission, every branch
 *   - "all"                  → every branch
 *   - "own" / "selected"     → a list of branch ids (the user's branches / the role's branches)
 * Pages call requirePermission(), server actions use protectedAction({ permission }),
 * API routes api({ permission }). Queries add the scope helpers below.
 */

/** "all" = every branch; otherwise the branch ids the permission applies to. */
export type BranchSet = "all" | number[];

export type Access = {
  superAdmin: boolean;
  /** Granted permissions. Unscoped ones map to "all". */
  grants: Partial<Record<Permission, BranchSet>>;
};

type HasAccess = { access: Access };

export function hasPermission(user: HasAccess, permission: Permission) {
  return user.access.superAdmin || permission in user.access.grants;
}

export function hasAnyPermission(user: HasAccess, permissions: readonly Permission[]) {
  return permissions.some((p) => hasPermission(user, p));
}

/** The branches a scoped permission covers; [] when the user doesn't have it. */
export function branchesFor(user: HasAccess, permission: ScopedPermission): BranchSet {
  if (user.access.superAdmin) return "all";
  return user.access.grants[permission] ?? [];
}

/** Union of several permissions' branches (e.g. dashboard: bookings.view or reports.view). */
export function branchesForAny(user: HasAccess, permissions: readonly ScopedPermission[]): BranchSet {
  const ids = new Set<number>();
  for (const p of permissions) {
    const set = branchesFor(user, p);
    if (set === "all") return "all";
    set.forEach((b) => ids.add(b));
  }
  return [...ids];
}

/** Never matches — for an empty branch list. */
const NONE = sql`1 = 0`;

/**
 * WHERE part for records that belong to a branch (employees, invoices, report rows).
 *   db.select().from(employees).where(and(..., branchScope(user, "employees.view", employees.branchId)))
 */
export function branchScope(user: HasAccess, permission: ScopedPermission | BranchSet, column: MySqlColumn): SQL | undefined {
  const set = typeof permission === "string" && permission !== "all" ? branchesFor(user, permission) : permission;
  if (set === "all") return undefined;
  return set.length ? inArray(column, set) : NONE;
}

/** May this user use `permission` on a record of branchId? */
export function canAccessBranch(user: HasAccess, permission: ScopedPermission, branchId: number | null) {
  const set = branchesFor(user, permission);
  if (set === "all") return true;
  return branchId !== null && set.includes(branchId);
}

/**
 * Bookings get their branch when a caregiver is assigned, so new (pending / confirmed)
 * bookings have no branch: anyone with the permission sees those, plus the bookings of
 * the permission's branches.
 */
export function bookingScope(user: HasAccess, permission: ScopedPermission | BranchSet, column: MySqlColumn): SQL | undefined {
  const set = typeof permission === "string" && permission !== "all" ? branchesFor(user, permission) : permission;
  if (set === "all") return undefined;
  return set.length ? or(isNull(column), inArray(column, set)) : isNull(column);
}

/** For a single booking: no branch yet, or one of the permission's branches. */
export function canAccessBooking(user: HasAccess, permission: ScopedPermission, branchId: number | null) {
  if (!hasPermission(user, permission)) return false;
  const set = branchesFor(user, permission);
  return set === "all" || branchId === null || set.includes(branchId);
}

/** Branches whose employees this user may assign (undefined = any branch). */
export function assignableBranches(user: HasAccess): number[] | undefined {
  const set = branchesFor(user, "bookings.assign");
  return set === "all" ? undefined : set;
}

/** Turn a role's stored grants into an Access (used by the DAL and tests). */
export function resolveAccess(
  role: { isSuperAdmin: boolean },
  rows: { permission: string; scope: "own" | "all" | "selected" | null; branchIds: number[] }[],
  userBranchIds: number[],
): Access {
  if (role.isSuperAdmin) return { superAdmin: true, grants: {} };
  const grants: Access["grants"] = {};
  for (const r of rows) {
    if (!isPermission(r.permission)) continue; // a permission removed from the catalogue
    const p = r.permission;
    if (!isScoped(p)) grants[p] = "all";
    else if (r.scope === "all") grants[p] = "all";
    else if (r.scope === "selected") grants[p] = [...r.branchIds];
    else grants[p] = [...userBranchIds]; // "own" (Branch-wise)
  }
  return { superAdmin: false, grants };
}

/** Permissions that let a user open a booking (each with its own branches). */
const BOOKING_PERMISSIONS = ["bookings.view", "bookings.assign", "bookings.deliver", "bookings.share", "reports.view"] as const;

/**
 * May this user open this booking (page, journey, confirmation)? A booking with no branch yet:
 * anyone who works with bookings. Otherwise: one of the booking permissions covers its branch.
 */
export function canSeeBooking(user: HasAccess, branchId: number | null) {
  if (branchId === null) return hasAnyPermission(user, [...BOOKING_PERMISSIONS, "bookings.callList", "bookings.create"]);
  return BOOKING_PERMISSIONS.some((p) => canAccessBooking(user, p, branchId));
}

/** A branch filter the user picked, kept only if the permission covers that branch. */
export function allowedBranch(user: HasAccess, permission: ScopedPermission, branchId: number | undefined | null) {
  if (!branchId) return undefined;
  const set = branchesFor(user, permission);
  return set === "all" || set.includes(branchId) ? branchId : undefined;
}

/**
 * A copy of the user whose "Dashboard & reports" branches are those of another permission
 * (Excel export / Drive): the export then holds only what that permission allows.
 */
export function withReportBranches<U extends HasAccess>(user: U, set: BranchSet): U {
  if (user.access.superAdmin) return user;
  return { ...user, access: { ...user.access, grants: { ...user.access.grants, "reports.view": set } } };
}
