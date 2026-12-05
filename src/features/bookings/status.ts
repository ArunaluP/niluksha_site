import "server-only";
import { eq } from "drizzle-orm";
import type { Tx } from "@/db";
import { bookings, bookingStatusLogs, employees, type Booking, type BookingStatus } from "@/db/schema";
import { noteActivity } from "@/lib/activity";
import type { CurrentUser } from "@/lib/dal";
import { ConflictError, NotFoundError } from "@/lib/errors";

/**
 * The booking life cycle — the ONLY place status rules live.
 *
 *   pending ─confirm▶ confirmed ─assign▶ assigned ─start▶ in_service ─deliver▶ delivered ─markPrinted▶ invoice_printed
 *      │                 │  ▲             │  │  └──────────deliver (all days at once)──────▲
 *      │                 │  └──unassign───┘  └assign (reassign)    in_service ─reassign▶ in_service (remaining days)
 *      └────ignore───────┴─────ignore─────┘──▶ ignored             in_service ─endEarly▶ delivered (delivered days only)
 *
 * Delivery = the caregiver arrived and care started. Days are delivered one by one or all
 * at once; the first delivery sets the real start. Once care has started the booking
 * can't be unassigned or ignored.
 */
export const TRANSITIONS = {
  confirm: { from: ["pending"], to: "confirmed" },
  ignore: { from: ["pending", "confirmed", "assigned"], to: "ignored" },
  assign: { from: ["confirmed", "assigned"], to: "assigned" },
  unassign: { from: ["assigned"], to: "confirmed" },
  start: { from: ["assigned"], to: "in_service" },
  reassign: { from: ["in_service"], to: "in_service" },
  deliver: { from: ["assigned", "in_service"], to: "delivered" },
  endEarly: { from: ["in_service"], to: "delivered" },
  markPrinted: { from: ["delivered"], to: "invoice_printed" },
} as const satisfies Record<string, { from: readonly BookingStatus[]; to: BookingStatus }>;

export type BookingAction = keyof typeof TRANSITIONS;

const ACTION_LABELS: Record<BookingAction, string> = {
  confirm: "confirm",
  ignore: "ignore",
  assign: "assign an employee to",
  unassign: "unassign",
  start: "start care for",
  reassign: "change the caregiver of",
  deliver: "mark as delivered",
  endEarly: "end early",
  markPrinted: "mark the invoice printed for",
};

/** Activity log: past-tense wording and the permission each step belongs to. */
const ACTIVITY: Record<BookingAction, { verb: string; action: string }> = {
  confirm: { verb: "Confirmed", action: "bookings.callList" },
  ignore: { verb: "Ignored", action: "bookings.callList" },
  assign: { verb: "Assigned", action: "bookings.assign" },
  unassign: { verb: "Unassigned", action: "bookings.assign" },
  start: { verb: "Started care for", action: "bookings.deliver" },
  reassign: { verb: "Changed the caregiver of", action: "bookings.assign" },
  deliver: { verb: "Marked delivered", action: "bookings.deliver" },
  endEarly: { verb: "Ended early", action: "bookings.deliver" },
  markPrinted: { verb: "Marked the invoice printed for", action: "invoices.print" },
};

async function employeeLabel(tx: Tx, employeeId: number | null | undefined) {
  if (!employeeId) return null;
  const [e] = await tx.select({ empNo: employees.empNo, fullName: employees.fullName }).from(employees).where(eq(employees.id, employeeId));
  return e ? `${e.empNo} ${e.fullName}` : `#${employeeId}`;
}

/** Locks the booking row for the rest of the transaction (no two users change it at once). */
export async function lockBooking(tx: Tx, bookingId: number): Promise<Booking> {
  const [row] = await tx.select().from(bookings).where(eq(bookings.id, bookingId)).for("update");
  if (!row) throw new NotFoundError("Booking");
  return row;
}

export function assertCan(booking: Booking, action: BookingAction) {
  const rule = TRANSITIONS[action];
  if (!(rule.from as readonly BookingStatus[]).includes(booking.status)) {
    throw new ConflictError(
      `Cannot ${ACTION_LABELS[action]} booking ${booking.bookingNo}: it is ${booking.status.replace("_", " ")}. ` +
        `Allowed only when ${rule.from.join(" / ").replaceAll("_", " ")}.`,
    );
  }
}

/**
 * Applies a status change inside a transaction:
 * checks the rule, updates the booking (+ extra columns) and writes the history log.
 */
export async function applyTransition(
  tx: Tx,
  booking: Booking,
  action: BookingAction,
  user: CurrentUser,
  extra: Partial<typeof bookings.$inferInsert> = {},
  note?: string,
) {
  assertCan(booking, action);
  const to = TRANSITIONS[action].to;
  await tx
    .update(bookings)
    .set({ ...extra, status: to })
    .where(eq(bookings.id, booking.id));
  await tx.insert(bookingStatusLogs).values({
    bookingId: booking.id,
    fromStatus: booking.status,
    toStatus: to,
    userId: user.id,
    employeeId: action === "assign" || action === "reassign" ? (extra.employeeId ?? null) : null,
    note: note ?? null,
  });

  const changes = [{ field: "status", label: "Status", from: booking.status.replace("_", " "), to: to.replace("_", " ") }].filter((c) => c.from !== c.to);
  let who = "";
  if ("employeeId" in extra && extra.employeeId !== booking.employeeId) {
    const [from, next] = await Promise.all([employeeLabel(tx, booking.employeeId), employeeLabel(tx, extra.employeeId)]);
    changes.push({ field: "employee", label: "Caregiver", from: from ?? "", to: next ?? "" });
    if (next) who = ` to ${next}`;
  }
  noteActivity({
    action: ACTIVITY[action].action,
    summary: `${ACTIVITY[action].verb} ${booking.bookingNo}${who}${note ? ` — "${note}"` : ""}`,
    entity: { type: "booking", id: booking.id, ref: booking.bookingNo },
    changes: changes.map((c) => ({ ...c, from: c.from || null, to: c.to || null })),
    branchId: extra.branchId ?? booking.branchId ?? null,
  });
}
