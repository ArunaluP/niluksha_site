import { unlockUser } from "@/features/users/service";
import { api, toId } from "@/lib/api";

/** POST /api/users/:id/unlock   clear a lock from wrong passwords   (users.manage) */
export const POST = api<{ id: string }>({ permission: "users.manage" }, async ({ params }) => unlockUser(toId(params.id, "User")));
