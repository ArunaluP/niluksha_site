import { RoleActiveSchema, setRoleActive } from "@/features/roles/service";
import { api, readBody, toId } from "@/lib/api";

/** POST /api/roles/:id/active   { isActive }   enable / disable (users of a disabled role are signed out)   (roles.manage) */
export const POST = api<{ id: string }>({ permission: "roles.manage" }, async ({ req, params }) =>
  setRoleActive(toId(params.id, "Role"), (await readBody(req, RoleActiveSchema)).isActive),
);
