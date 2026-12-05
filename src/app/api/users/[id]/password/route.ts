import { PasswordResetSchema, resetPassword } from "@/features/users/service";
import { api, readBody, toId } from "@/lib/api";

/** POST /api/users/:id/password   { password }   set a new password (also unlocks)   (users.manage) */
export const POST = api<{ id: string }>({ permission: "users.manage" }, async ({ req, params }) =>
  resetPassword(toId(params.id, "User"), await readBody(req, PasswordResetSchema)),
);
