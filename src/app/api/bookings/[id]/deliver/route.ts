import { deliverBooking, DeliverSchema } from "@/features/bookings/service";
import { api, readBody, toId } from "@/lib/api";

/**
 * POST /api/bookings/:id/deliver   { days?: number | "all", note? }
 * The caregiver arrived: delivers the next `days` days (default "all" = the rest of the session).
 * The first delivery sets the real start (and moves the session to today if it's later than booked).
 * Some days → in_service; all days → delivered + invoice created.
 */
export const POST = api<{ id: string }>({ permission: "bookings.deliver" }, async ({ req, params, user }) =>
  deliverBooking(toId(params.id, "Booking"), user, await readBody(req, DeliverSchema)),
);
