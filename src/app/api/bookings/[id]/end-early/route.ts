import { endBookingEarly, NoteSchema } from "@/features/bookings/service";
import { api, readBody, toId } from "@/lib/api";

/** POST /api/bookings/:id/end-early   { note? }   in service → delivered after the days delivered so far (invoice for those days) */
export const POST = api<{ id: string }>({ permission: "bookings.deliver" }, async ({ req, params, user }) => {
  const { note } = await readBody(req, NoteSchema);
  return endBookingEarly(toId(params.id, "Booking"), user, note);
});
