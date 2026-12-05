import { deleteRole, getRole, RoleUpdateSchema, updateRole } from "@/features/roles/service";
import { api, readBody, toId } from "@/lib/api";

/** GET /api/roles/:id   permissions + users in this role   (roles.manage) */
export const GET = api<{ id: string }>({ permission: "roles.manage" }, async ({ params }) => getRole(toId(params.id, "Role")));

/** PATCH /api/roles/:id   { name?, grants? }   (grants replace the old list)   (roles.manage) */
export const PATCH = api<{ id: string }>({ permission: "roles.manage" }, async ({ req, params }) =>
  updateRole(toId(params.id, "Role"), await readBody(req, RoleUpdateSchema)),
);

/** DELETE /api/roles/:id   only a role without users (otherwise disable it)   (roles.manage) */
export const DELETE = api<{ id: string }>({ permission: "roles.manage" }, async ({ params }) => deleteRole(toId(params.id, "Role")));
