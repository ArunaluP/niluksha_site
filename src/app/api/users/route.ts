import { createUser, listUsers, UserCreateSchema, UserListQuery } from "@/features/users/service";
import { api, ok, readBody, readQuery } from "@/lib/api";

/** GET /api/users?roleId=&search=&active=   (users.manage) */
export const GET = api({ permission: "users.manage" }, async ({ req }) => listUsers(readQuery(req, UserListQuery)));

/** POST /api/users   { name, email, password, roleId, branchIds? }   (users.manage) */
export const POST = api({ permission: "users.manage" }, async ({ req }) => ok(await createUser(await readBody(req, UserCreateSchema)), 201));
