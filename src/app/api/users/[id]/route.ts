import { getUser, updateUser, UserUpdateSchema } from "@/features/users/service";
import { api, readBody, toId } from "@/lib/api";

/** GET /api/users/:id   (users.manage) */
export const GET = api<{ id: string }>({ permission: "users.manage" }, async ({ params }) => getUser(toId(params.id, "User")));

/** PATCH /api/users/:id   { name?, email?, roleId?, branchIds?, isActive? }   (users.manage) */
export const PATCH = api<{ id: string }>({ permission: "users.manage" }, async ({ req, params, user }) =>
  updateUser(toId(params.id, "User"), await readBody(req, UserUpdateSchema), user),
);
