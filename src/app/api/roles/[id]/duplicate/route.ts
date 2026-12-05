import { duplicateRole } from "@/features/roles/service";
import { api, ok, toId } from "@/lib/api";

/** POST /api/roles/:id/duplicate   copy the role as "<name> (copy)"   (roles.manage) */
export const POST = api<{ id: string }>({ permission: "roles.manage" }, async ({ params, user }) => ok(await duplicateRole(toId(params.id, "Role"), user), 201));
