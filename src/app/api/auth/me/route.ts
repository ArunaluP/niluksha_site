import { api } from "@/lib/api";
import { ALL_PERMISSIONS, hasPermission, isScoped, branchesFor, type ScopedPermission } from "@/lib/permissions";

/**
 * GET /api/auth/me — who is logged in, their role, and what they may do.
 * `branches` lists, for each branch-aware permission, "all" or the branch ids it covers.
 */
export const GET = api({}, async ({ user }) => {
  const permissions = ALL_PERMISSIONS.filter((p) => hasPermission(user, p));
  const branches = Object.fromEntries(permissions.filter(isScoped).map((p) => [p, branchesFor(user, p as ScopedPermission)]));
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.roleName,
    roleId: user.roleId,
    superAdmin: user.isSuperAdmin,
    branchIds: user.branchIds,
    permissions,
    branches,
  };
});
