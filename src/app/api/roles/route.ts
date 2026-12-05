import { createRole, listRoles, RoleSaveSchema } from "@/features/roles/service";
import { api, ok, readBody } from "@/lib/api";

/** GET /api/roles   every role with its permissions and user counts   (roles.manage) */
export const GET = api({ permission: "roles.manage" }, async () => listRoles());

/**
 * POST /api/roles   { name, grants: [{ permission, scope?, branchIds? }] }   (roles.manage)
 * scope (branch-aware permissions only): "own" (user's branches) | "all" | "selected" (+ branchIds)
 */
export const POST = api({ permission: "roles.manage" }, async ({ req, user }) => ok(await createRole(await readBody(req, RoleSaveSchema), user), 201));
