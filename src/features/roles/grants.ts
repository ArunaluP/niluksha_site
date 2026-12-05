import "server-only";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { rolePermissionBranches, rolePermissions, userBranches } from "@/db/schema";

export type StoredGrant = { permission: string; scope: "own" | "all" | "selected" | null; branchIds: number[] };

/** A role's permissions with the branches of 'selected' ones. */
export async function loadRoleGrants(roleId: number): Promise<StoredGrant[]> {
  const [perms, picked] = await Promise.all([
    db.select({ permission: rolePermissions.permission, scope: rolePermissions.scope }).from(rolePermissions).where(eq(rolePermissions.roleId, roleId)),
    db
      .select({ permission: rolePermissionBranches.permission, branchId: rolePermissionBranches.branchId })
      .from(rolePermissionBranches)
      .where(eq(rolePermissionBranches.roleId, roleId)),
  ]);
  return perms.map((p) => ({ ...p, branchIds: picked.filter((b) => b.permission === p.permission).map((b) => b.branchId) }));
}

export async function loadUserBranchIds(userId: number): Promise<number[]> {
  const rows = await db.select({ branchId: userBranches.branchId }).from(userBranches).where(eq(userBranches.userId, userId)).orderBy(asc(userBranches.branchId));
  return rows.map((r) => r.branchId);
}
