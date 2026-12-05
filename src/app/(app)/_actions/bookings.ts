"use server";

/**
 * Server actions used by the screens. Each one is a thin wrapper:
 * protectedAction (login + permission + validation) → the same service the REST API uses.
 */
import { loadBookingConfirmation } from "@/features/bookings/confirmation";
import { revalidatePath } from "next/cache";
import * as z from "zod";
import {
  assignEmployee,
  BookingCreateSchema,
  BookingUpdateSchema,
  confirmBooking,
  createBooking,
  deliverBooking,
  DeliverSchema,
  endBookingEarly,
  getAvailableForBooking,
  ignoreBooking,
  unassignEmployee,
  updateBooking,
} from "@/features/bookings/service";
import { addPatient, createCustomer, CustomerCreateSchema, PatientCreateSchema, searchCustomers, getCustomer } from "@/features/customers/service";
import { markInvoicePrinted, recordPrint } from "@/features/invoices/service";
import { protectedAction } from "@/lib/action";
import { id, optText } from "@/lib/validation";

const WithNote = z.object({ id, note: optText(255) });
const refresh = () => revalidatePath("/", "layout");

// ------------------------------------------------------------ booking workflow
export const confirmBookingAction = protectedAction({ permission: "bookings.callList", schema: WithNote }, async ({ id, note }, user) => {
  await confirmBooking(id, user, note);
  refresh();
  return null;
});

export const ignoreBookingAction = protectedAction({ permission: "bookings.callList", schema: WithNote }, async ({ id, note }, user) => {
  await ignoreBooking(id, user, note);
  refresh();
  return null;
});

export const availableEmployeesAction = protectedAction({ permission: "bookings.assign", schema: z.object({ id }), audit: false }, async ({ id }, user) =>
  getAvailableForBooking(id, user),
);

export const assignEmployeeAction = protectedAction(
  { permission: "bookings.assign", schema: z.object({ id, employeeId: id, note: optText(255) }) },
  async ({ id, employeeId, note }, user) => {
    await assignEmployee(id, employeeId, user, note);
    refresh();
    return null;
  },
);

export const unassignEmployeeAction = protectedAction({ permission: "bookings.assign", schema: WithNote }, async ({ id, note }, user) => {
  await unassignEmployee(id, user, note);
  refresh();
  return null;
});

/** Deliver the next `days` days ("all" = the rest); the first delivery is the real start. */
export const deliverBookingAction = protectedAction(
  { permission: "bookings.deliver", schema: DeliverSchema.extend({ id }) },
  async ({ id, ...input }, user) => {
    const res = await deliverBooking(id, user, input);
    refresh();
    return { invoiceId: res.invoiceId, status: res.booking.status, deliveredDays: res.booking.deliveredDays, days: res.booking.days };
  },
);

/** The patient no longer needs care: end after the delivered days (invoice for those days). */
export const endBookingEarlyAction = protectedAction({ permission: "bookings.deliver", schema: WithNote }, async ({ id, note }, user) => {
  const res = await endBookingEarly(id, user, note);
  refresh();
  return { invoiceId: res.invoiceId };
});

// ------------------------------------------------------------ booking form
export const createBookingAction = protectedAction({ permission: "bookings.create", schema: BookingCreateSchema }, async (input, user) => {
  const b = await createBooking(input, user);
  refresh();
  // for "Send on WhatsApp" on the done screen
  const c = await loadBookingConfirmation(b.id);
  return { id: b.id, bookingNo: b.bookingNo, customerId: c?.customerId ?? input.customerId, whatsappNumber: c?.whatsappNumber ?? null };
});

export const updateBookingAction = protectedAction(
  { permission: "bookings.create", schema: BookingUpdateSchema.extend({ id }) },
  async ({ id, ...input }, user) => {
    await updateBooking(id, input, user);
    refresh();
    return null;
  },
);

export const searchCustomersAction = protectedAction(
  { permission: ["customers.view", "bookings.create"], schema: z.object({ q: z.string().trim().min(2).max(100) }), audit: false },
  async ({ q }) => (await searchCustomers({ q, page: 1, pageSize: 8 })).items as { id: number; customerNo: string; fullName: string; phone: string; nic: string | null; city: string | null; patientCount: number }[],
);

export const getCustomerAction = protectedAction({ permission: ["customers.view", "bookings.create"], schema: z.object({ id }), audit: false }, async ({ id }) => getCustomer(id));

export const createCustomerAction = protectedAction({ permission: ["customers.manage", "bookings.create"], schema: CustomerCreateSchema }, async (input, user) => {
  const c = await createCustomer(input, user);
  refresh();
  return c;
});

export const addPatientAction = protectedAction(
  { permission: ["customers.manage", "bookings.create"], schema: PatientCreateSchema.extend({ customerId: id }) },
  async ({ customerId, ...input }) => {
    const p = await addPatient(customerId, input);
    refresh();
    return p;
  },
);

// ------------------------------------------------------------ invoices
export const recordPrintAction = protectedAction({ permission: "invoices.print", schema: z.object({ id }) }, async ({ id }, user) => {
  await recordPrint(id, user);
  return null;
});

export const markInvoicePrintedAction = protectedAction({ permission: "invoices.print", schema: WithNote }, async ({ id, note }, user) => {
  await markInvoicePrinted(id, user, note);
  refresh();
  return null;
});
