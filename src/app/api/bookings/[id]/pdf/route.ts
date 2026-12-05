import { getBookingConfirmation } from "@/features/bookings/confirmation";
import { bookingPdf } from "@/features/bookings/pdf";
import { noteActivity } from "@/lib/activity";
import { api, toId } from "@/lib/api";

/** GET /api/bookings/:id/pdf   the booking confirmation as a PDF file (?inline=1 to open instead of download) */
export const GET = api<{ id: string }>({ permission: "bookings.share" }, async ({ req, params, user }) => {
  const b = await getBookingConfirmation(toId(params.id, "Booking"), user);
  const pdf = await bookingPdf(b);
  const inline = new URL(req.url).searchParams.get("inline") === "1";
  noteActivity({
    summary: `${inline ? "Opened" : "Downloaded"} the confirmation PDF of booking ${b.bookingNo}`,
    entity: { type: "booking", id: b.id, ref: b.bookingNo },
    branchId: b.branchId,
  });
  return new Response(Buffer.from(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${b.bookingNo}.pdf"`,
      "Cache-Control": "private, no-store",
    },
  });
});
