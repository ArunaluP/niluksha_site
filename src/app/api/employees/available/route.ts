import { AvailableQuery, listAvailableEmployees } from "@/features/employees/service";
import { api, readQuery } from "@/lib/api";
import { assignableBranches } from "@/lib/permissions";

/** GET /api/employees/available?date=YYYY-MM-DD&branchId=   free employees of the branches the user may assign for */
export const GET = api({ permission: "bookings.assign" }, async ({ req, user }) => {
  const q = readQuery(req, AvailableQuery);
  const allowed = assignableBranches(user); // undefined = every branch
  const pick = q.branchId ? [q.branchId] : undefined;
  const branchIds = allowed === undefined ? pick : pick ? pick.filter((b) => allowed.includes(b)) : allowed;
  return listAvailableEmployees(q.date, branchIds);
});
