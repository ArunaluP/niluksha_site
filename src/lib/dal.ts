import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { roles, users } from "@/db/schema";
import { loadRoleGrants, loadUserBranchIds } from "@/features/roles/grants";
import { decrypt, SESSION_COOKIE } from "./session";
import { hasPermission, hasAnyPermission, resolveAccess, type Permission } from "./permissions";

/**
 * Data Access Layer — the SECURE auth check.
 * proxy.ts only does a quick cookie check; this file confirms on every request that the
 * user still exists, is active, and that their role is enabled, then loads the role's
 * permissions with their branches. So disabling a user or a role, or changing a role's
 * permissions, takes effect on the very next page / API call.
 */

export const getSession = cache(async () => {
  const cookieStore = await cookies();
  return decrypt(cookieStore.get(SESSION_COOKIE)?.value);
});

export const getCurrentUser = cache(async () => {
  const session = await getSession();
  if (!session) return null;

  const [row] = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      isActive: users.isActive,
      roleId: roles.id,
      roleName: roles.name,
      roleActive: roles.isActive,
      isSuperAdmin: roles.isSuperAdmin,
    })
    .from(users)
    .innerJoin(roles, eq(roles.id, users.roleId))
    .where(eq(users.id, session.userId))
    .limit(1);

  if (!row || !row.isActive || !row.roleActive) return null;
  const [grants, branchIds] = await Promise.all([row.isSuperAdmin ? [] : loadRoleGrants(row.roleId), loadUserBranchIds(row.id)]);
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    roleId: row.roleId,
    roleName: row.roleName,
    isSuperAdmin: row.isSuperAdmin,
    branchIds,
    access: resolveAccess({ isSuperAdmin: row.isSuperAdmin }, grants, branchIds),
  };
});

export type CurrentUser = NonNullable<Awaited<ReturnType<typeof getCurrentUser>>>;

/**
 * Where a page sends someone whose session is no longer valid (logged out, user or role
 * disabled): this route clears the cookie first, so the login page doesn't bounce back.
 */
export const SESSION_ENDED_PATH = "/session-ended";

/** Use in pages/layouts: sends visitors without a valid session to /login. */
export async function requireUser(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect(SESSION_ENDED_PATH);
  return user;
}

/** Use in pages: logged in AND allowed (any of the permissions), otherwise /no-access. */
export async function requirePermission(...permissions: [Permission, ...Permission[]]): Promise<CurrentUser> {
  const user = await requireUser();
  if (!(permissions.length === 1 ? hasPermission(user, permissions[0]) : hasAnyPermission(user, permissions))) redirect("/no-access");
  return user;
}
