import { ok } from "@/lib/api";
import { deleteSession } from "@/lib/session";
import { logLogout } from "@/features/auth/service";
import { getCurrentUser } from "@/lib/dal";

/** POST /api/auth/logout — clears the session cookie. */
export async function POST() {
  await logLogout(await getCurrentUser());
  await deleteSession();
  return ok({ loggedOut: true });
}
