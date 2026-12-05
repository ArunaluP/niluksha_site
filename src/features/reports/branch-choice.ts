import "server-only";
import { listBranches } from "@/features/branches/service";
import type { CurrentUser } from "@/lib/dal";
import { branchesFor } from "@/lib/permissions";

/**
 * The branch filter on report pages: shown when the user's report branches are "all"
 * or more than one; lists only those branches. `limited` = not every branch.
 */
export async function reportBranchOptions(user: CurrentUser) {
  const set = branchesFor(user, "reports.view");
  if (set !== "all" && set.length <= 1) return { canPick: false, branches: [] as Awaited<ReturnType<typeof listBranches>>, limited: true };
  const list = await listBranches({});
  return { canPick: true, branches: set === "all" ? list : list.filter((b) => set.includes(b.id)), limited: set !== "all" };
}
