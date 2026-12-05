import "server-only";
import { and, asc, count, desc, eq, gte, inArray, like, lte, or, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/mysql-core";
import * as z from "zod";
import { diff, noteActivity } from "@/lib/activity";
import { db, type Tx } from "@/db";
import {
  BOOKING_STATUSES,
  bookingDays,
  bookings,
  bookingStatusLogs,
  branches,
  customers,
  employees,
  hospitals,
  invoices,
  patients,
  users,
  type Booking,
} from "@/db/schema";
import type { CurrentUser } from "@/lib/dal";
import { addDays, endDateOf, lkTime, MAX_BOOKING_DAYS, today } from "@/lib/dates";
import { AppError, ValidationError, ConflictError, ForbiddenError, NotFoundError } from "@/lib/errors";
import { assignableBranches, bookingScope, branchesFor, canAccessBooking, canSeeBooking, type ScopedPermission } from "@/lib/permissions";
import { nextNumber } from "@/lib/sequences";
import { id, isoDate, nullableBedNo, nullableText, nullableWardNo, optBedNo, optText, optWardNo, pageParams, pagination, time, type Paged } from "@/lib/validation";
import { assertEmployeeCanWork, listAvailableEmployees } from "../employees/service";
import { packageForBooking } from "../packages/service";
import { applyTransition, assertCan, lockBooking } from "./status";

// ======================================================================= schemas
const daysField = z.coerce
  .number({ error: "Enter the number of days." })
  .int({ error: "Days must be a whole number." })
  .min(1, { error: "At least 1 day." })
  .max(MAX_BOOKING_DAYS, { error: `At most ${MAX_BOOKING_DAYS} days per booking.` });

const locationFields = {
  locationType: z.enum(["home", "hospital"], { error: "Location must be home or hospital." }),
  hospitalId: id.nullable().optional(),
  wardNo: optWardNo,
  bedNo: optBedNo,
  serviceAddress: optText(255),
};

export const BookingCreateSchema = z
  .object({
    customerId: id,
    patientId: id,
    serviceDate: isoDate,
    /** Days in a row from serviceDate (same caregiver). Invoice = package price x days. */
    days: daysField.default(1),
    startTime: time.optional(),
    /** Leave out to use the default package. */
    packageId: id.optional(),
    ...locationFields,
    notes: optText(2000),
  })
  .refine((b) => b.locationType !== "hospital" || b.hospitalId, {
    error: "Select a hospital for a hospital booking.",
    path: ["hospitalId"],
  });

export const BookingUpdateSchema = z.object({
  patientId: id.optional(),
  serviceDate: isoDate.optional(),
  /** Can also be changed after assignment (until delivered). */
  days: daysField.optional(),
  startTime: time.optional(),
  packageId: id.optional(),
  locationType: locationFields.locationType.optional(),
  hospitalId: id.nullable().optional(),
  wardNo: nullableWardNo,
  bedNo: nullableBedNo,
  serviceAddress: nullableText(255),
  notes: nullableText(2000),
});

const statusList = z
  .string()
  .transform((s) => s.split(",").map((x) => x.trim()))
  .pipe(z.array(z.enum(BOOKING_STATUSES)));

export const BookingListQuery = z.object({
  date: isoDate.optional(),
  from: isoDate.optional(),
  to: isoDate.optional(),
  status: statusList.optional(), // e.g. status=pending,confirmed
  customerId: id.optional(),
  employeeId: id.optional(),
  branchId: id.optional(),
  q: optText(100), // booking no, customer name or phone, patient name
  ...pagination,
});

export const CallListQuery = z.object({
  day: z.enum(["today", "tomorrow"]).optional(),
  date: isoDate.optional(), // overrides day
  view: z.enum(["pending", "done", "all"]).default("pending"),
});

export const NoteSchema = z.object({ note: optText(255) });
export const AssignSchema = z.object({ employeeId: id, note: optText(255) });

// ======================================================================= reads
const listColumns = {
  id: bookings.id,
  bookingNo: bookings.bookingNo,
  serviceDate: bookings.serviceDate,
  days: bookings.days,
  deliveredDays: bookings.deliveredDays,
  endDate: bookings.endDate,
  startTime: bookings.startTime,
  startedAt: bookings.startedAt,
  packageId: bookings.packageId,
  packageName: bookings.packageName,
  durationHours: bookings.durationHours,
  status: bookings.status,
  rate: bookings.rate,
  locationType: bookings.locationType,
  hospitalId: bookings.hospitalId,
  hospitalName: hospitals.name,
  hospitalType: hospitals.type,
  wardNo: bookings.wardNo,
  bedNo: bookings.bedNo,
  serviceAddress: bookings.serviceAddress,
  customerId: bookings.customerId,
  customerNo: customers.customerNo,
  customerName: customers.fullName,
  customerPhone: customers.phone,
  customerAltPhone: customers.altPhone,
  patientId: bookings.patientId,
  patientName: patients.fullName,
  employeeId: bookings.employeeId,
  employeeName: employees.fullName,
  employeePhone: employees.phone,
  branchId: bookings.branchId,
  branchName: branches.name,
  notes: bookings.notes,
  createdAt: bookings.createdAt,
};

function baseBookingQuery() {
  return db
    .select(listColumns)
    .from(bookings)
    .innerJoin(customers, eq(customers.id, bookings.customerId))
    .innerJoin(patients, eq(patients.id, bookings.patientId))
    .leftJoin(hospitals, eq(hospitals.id, bookings.hospitalId))
    .leftJoin(employees, eq(employees.id, bookings.employeeId))
    .leftJoin(branches, eq(branches.id, bookings.branchId))
    .$dynamic();
}

/** Bookings list. `permission`: whose branches limit it (the Assignments page uses its own). */
export async function listBookings(q: z.infer<typeof BookingListQuery>, user: CurrentUser, permission: ScopedPermission = "bookings.view"): Promise<Paged<unknown>> {
  const where: (SQL | undefined)[] = [bookingScope(user, permission, bookings.branchId)];
  // Date filters match a booking on any of its days (service_date … end_date).
  if (q.date) where.push(lte(bookings.serviceDate, q.date), gte(bookings.endDate, q.date));
  if (q.from) where.push(gte(bookings.endDate, q.from));
  if (q.to) where.push(lte(bookings.serviceDate, q.to));
  if (q.status?.length) where.push(inArray(bookings.status, q.status));
  if (q.customerId) where.push(eq(bookings.customerId, q.customerId));
  if (q.employeeId) where.push(eq(bookings.employeeId, q.employeeId));
  if (q.branchId) where.push(eq(bookings.branchId, q.branchId));
  if (q.q) {
    const s = `%${q.q}%`;
    where.push(
      or(like(bookings.bookingNo, s), like(customers.fullName, s), like(customers.phone, s), like(patients.fullName, s)),
    );
  }
  const { limit, offset } = pageParams(q);
  const [items, [{ total }]] = await Promise.all([
    baseBookingQuery()
      .where(and(...where))
      .orderBy(desc(bookings.serviceDate), asc(bookings.startTime), desc(bookings.id))
      .limit(limit)
      .offset(offset),
    db
      .select({ total: count() })
      .from(bookings)
      .innerJoin(customers, eq(customers.id, bookings.customerId))
      .innerJoin(patients, eq(patients.id, bookings.patientId))
      .where(and(...where)),
  ]);
  return { items, total, page: q.page, pageSize: q.pageSize };
}

/** Full booking: details, status history and invoice (if delivered). */
export async function getBooking(bookingId: number, user: CurrentUser) {
  const [row] = await baseBookingQuery().where(eq(bookings.id, bookingId));
  if (!row || !canSeeBooking(user, row.branchId)) throw new NotFoundError("Booking");

  const dayEmployee = alias(employees, "day_employee");
  const [history, [invoice], deliveredDayList] = await Promise.all([
    db
      .select({
        id: bookingStatusLogs.id,
        fromStatus: bookingStatusLogs.fromStatus,
        toStatus: bookingStatusLogs.toStatus,
        note: bookingStatusLogs.note,
        userName: users.name,
        createdAt: bookingStatusLogs.createdAt,
      })
      .from(bookingStatusLogs)
      .innerJoin(users, eq(users.id, bookingStatusLogs.userId))
      .where(eq(bookingStatusLogs.bookingId, bookingId))
      .orderBy(asc(bookingStatusLogs.id)),
    db
      .select({ id: invoices.id, invoiceNo: invoices.invoiceNo, amount: invoices.amount, status: invoices.status })
      .from(invoices)
      .where(eq(invoices.bookingId, bookingId)),
    // the days delivered so far: date, caregiver, when, by whom
    db
      .select({
        dayNo: bookingDays.dayNo,
        serviceDate: bookingDays.serviceDate,
        employeeName: dayEmployee.fullName,
        deliveredAt: bookingDays.deliveredAt,
        deliveredByName: users.name,
      })
      .from(bookingDays)
      .leftJoin(dayEmployee, eq(dayEmployee.id, bookingDays.employeeId))
      .leftJoin(users, eq(users.id, bookingDays.deliveredBy))
      .where(eq(bookingDays.bookingId, bookingId))
      .orderBy(asc(bookingDays.dayNo)),
  ]);
  return { ...row, history, invoice: invoice ?? null, deliveredDayList };
}

/** Same as getBooking, found by booking number ("BK-2026-00018"). Other branches → 404. */
export async function getBookingByNo(bookingNo: string, user: CurrentUser) {
  const [row] = await db.select({ id: bookings.id }).from(bookings).where(eq(bookings.bookingNo, bookingNo.toUpperCase()));
  if (!row) throw new NotFoundError("Booking");
  return getBooking(row.id, user);
}

/**
 * The call center's daily list. view=pending: still to call;
 * view=done: already confirmed/ignored/assigned/...; view=all: everything that day.
 */
export async function getCallList(q: z.infer<typeof CallListQuery>, user: CurrentUser) {
  const date = q.date ?? (q.day === "tomorrow" ? addDays(today(), 1) : today());
  const statusFilter =
    q.view === "pending" ? eq(bookings.status, "pending") : q.view === "done" ? inArray(bookings.status, BOOKING_STATUSES.filter((s) => s !== "pending")) : undefined;

  const [items, summary] = await Promise.all([
    baseBookingQuery()
      .where(and(eq(bookings.serviceDate, date), statusFilter, bookingScope(user, branchesFor(user, "bookings.view"), bookings.branchId)))
      .orderBy(asc(bookings.startTime), asc(bookings.id)),
    db
      .select({ status: bookings.status, total: count() })
      .from(bookings)
      .where(and(eq(bookings.serviceDate, date), bookingScope(user, branchesFor(user, "bookings.view"), bookings.branchId)))
      .groupBy(bookings.status),
  ]);
  const counts = Object.fromEntries(BOOKING_STATUSES.map((s) => [s, 0])) as Record<string, number>;
  for (const r of summary) counts[r.status] = r.total;
  return { date, view: q.view, counts, items };
}

// ======================================================================= create / update
async function checkLocation(
  input: { locationType?: "home" | "hospital"; hospitalId?: number | null; serviceAddress?: string | null },
  fallbackAddress: string | null,
) {
  if (input.locationType === "hospital") {
    if (!input.hospitalId) throw new AppError("Select a hospital for a hospital booking.");
    const [h] = await db.select({ isActive: hospitals.isActive }).from(hospitals).where(eq(hospitals.id, input.hospitalId));
    if (!h) throw new AppError("Hospital not found.");
    if (!h.isActive) throw new AppError("This hospital is inactive.");
    return { hospitalId: input.hospitalId, serviceAddress: input.serviceAddress ?? null };
  }
  // Home care: use the given address, else the patient's / customer's address.
  const address = input.serviceAddress || fallbackAddress;
  if (!address) throw new AppError("Enter the service address for home care (the patient has no saved address).");
  return { hospitalId: null, serviceAddress: address };
}

/** Name, hours and price are copied from the package onto the booking. */
function fromPackage(p: { id: number; name: string; durationHours: number; price: string }) {
  return { packageId: p.id, packageName: p.name, durationHours: p.durationHours, rate: p.price };
}

/** Hospital: ward no required, bed no optional. Home care: both cleared. */
function hospitalBed(locationType: "home" | "hospital", wardNo?: string | null, bedNo?: string | null) {
  if (locationType !== "hospital") return { wardNo: null, bedNo: null };
  if (!wardNo) throw new ValidationError({ wardNo: ["Ward no is required for a hospital booking."] });
  return { wardNo, bedNo: bedNo ?? null };
}

function checkDate(date: string) {
  if (date < today()) throw new AppError(`The service date can't be in the past (today is ${today()}).`);
}

async function getPatientOfCustomer(patientId: number, customerId: number) {
  const [p] = await db
    .select({ id: patients.id, address: patients.address, customerAddress: customers.address, customerId: patients.customerId })
    .from(patients)
    .innerJoin(customers, eq(customers.id, patients.customerId))
    .where(eq(patients.id, patientId));
  if (!p) throw new AppError("Patient not found.");
  if (p.customerId !== customerId) throw new AppError("This patient is not registered under the selected customer.");
  return p;
}

export async function createBooking(input: z.infer<typeof BookingCreateSchema>, user: CurrentUser) {
  checkDate(input.serviceDate);
  const [customer] = await db.select({ id: customers.id }).from(customers).where(eq(customers.id, input.customerId));
  if (!customer) throw new AppError("Customer not found.");
  const patient = await getPatientOfCustomer(input.patientId, input.customerId);
  const location = await checkLocation(input, patient.address ?? patient.customerAddress);
  const pkg = await packageForBooking(input.packageId);

  const bookingId = await db.transaction(async (tx) => {
    const bookingNo = await nextNumber(tx, "booking");
    const [res] = await tx.insert(bookings).values({
      bookingNo,
      customerId: input.customerId,
      patientId: input.patientId,
      serviceDate: input.serviceDate,
      days: input.days,
      startTime: input.startTime ?? "08:00:00",
      locationType: input.locationType,
      ...hospitalBed(input.locationType, input.wardNo, input.bedNo),
      ...location,
      ...fromPackage(pkg),
      notes: input.notes ?? null,
      createdBy: user.id,
    });
    await tx.insert(bookingStatusLogs).values({ bookingId: res.insertId, fromStatus: null, toStatus: "pending", userId: user.id });
    return res.insertId;
  });
  const row = await getBooking(bookingId, user);
  noteActivity({
    action: "bookings.create",
    summary: `Created booking ${row.bookingNo} for ${row.patientName} (${row.customerNo} ${row.customerName}) · ${row.serviceDate}${row.days > 1 ? ` · ${row.days} days` : ""} · ${row.packageName ?? `${row.durationHours} h`}`,
    entity: { type: "booking", id: row.id, ref: row.bookingNo },
  });
  return row;
}

const BOOKING_FIELDS = {
  serviceDate: "Date",
  days: "Days",
  startTime: "Start time",
  packageName: "Package",
  rate: "Rate",
  locationType: "Location",
  hospitalName: "Hospital",
  wardNo: "Ward",
  bedNo: "Bed",
  serviceAddress: "Address",
  patientName: "Patient",
  notes: "Notes",
};

/** Activity log for an edit: compares the booking before and after. */
async function noteBookingEdit(before: Awaited<ReturnType<typeof getBooking>>, user: CurrentUser) {
  const row = await getBooking(before.id, user);
  noteActivity({
    action: "bookings.create",
    summary: `Edited booking ${row.bookingNo}`,
    entity: { type: "booking", id: row.id, ref: row.bookingNo },
    changes: diff(before, row, BOOKING_FIELDS),
    branchId: row.branchId,
  });
  return row;
}

/**
 * Change date/time/location/patient/package — only before an employee is assigned.
 * The number of days can also be changed once assigned and while care runs (in service, not
 * below the days already delivered): the caregiver must be free on the days still to come.
 */
export async function updateBooking(bookingId: number, input: z.infer<typeof BookingUpdateSchema>, user: CurrentUser) {
  const [current] = await db.select().from(bookings).where(eq(bookings.id, bookingId));
  // New bookings (no branch yet): anyone who creates bookings; assigned ones: within "View bookings".
  if (!current || !canSeeBooking(user, current.branchId)) throw new NotFoundError("Booking");
  if (current.branchId !== null && !canAccessBooking(user, "bookings.view", current.branchId)) {
    throw new ForbiddenError("This booking belongs to a branch you don't work with.");
  }
  const before = await getBooking(bookingId, user);
  const onlyDays = Object.keys(input).every((k) => k === "days");
  if ((current.status === "assigned" || current.status === "in_service") && onlyDays) {
    if (input.days !== undefined && input.days !== current.days) {
      await db.transaction(async (tx) => {
        const b = await lockBooking(tx, bookingId);
        if ((b.status !== "assigned" && b.status !== "in_service") || !b.employeeId) {
          throw new ConflictError(`Booking ${b.bookingNo} changed meanwhile; reload and try again.`);
        }
        if (input.days! <= b.deliveredDays) {
          throw new AppError(
            `${b.deliveredDays} day${b.deliveredDays === 1 ? " is" : "s are"} already delivered. Keep more days than that, or use "End session early".`,
          );
        }
        // the caregiver must be free on the days still to come (delivered days are done)
        const firstOpen = addDays(b.serviceDate, b.deliveredDays);
        await assertEmployeeCanWork(b.employeeId, firstOpen, endDateOf(b.serviceDate, input.days!), { tx, excludeBookingId: b.id });
        await tx.update(bookings).set({ days: input.days }).where(eq(bookings.id, bookingId));
      });
    }
    if (input.notes !== undefined) await db.update(bookings).set({ notes: input.notes }).where(eq(bookings.id, bookingId));
    return noteBookingEdit(before, user);
  }
  if (current.status !== "pending" && current.status !== "confirmed") {
    throw new ConflictError(
      current.status === "assigned"
        ? `Booking ${current.bookingNo} is assigned; only the number of days can be changed now. Unassign the caregiver to change other details.`
        : current.status === "in_service"
          ? `Care has started for ${current.bookingNo}; only the number of days can be changed now.`
        : `Booking ${current.bookingNo} is ${current.status}; details can only be changed while pending or confirmed.`,
    );
  }
  if (input.serviceDate) checkDate(input.serviceDate);

  const patientId = input.patientId ?? current.patientId;
  const patient = await getPatientOfCustomer(patientId, current.customerId);

  const set: Partial<typeof bookings.$inferInsert> = {};
  if (input.patientId) set.patientId = input.patientId;
  if (input.serviceDate) set.serviceDate = input.serviceDate;
  if (input.days) set.days = input.days;
  if (input.startTime) set.startTime = input.startTime;
  if (input.notes !== undefined) set.notes = input.notes;
  if (input.packageId && input.packageId !== current.packageId) Object.assign(set, fromPackage(await packageForBooking(input.packageId)));

  const touchesLocation =
    input.locationType !== undefined || input.hospitalId !== undefined || input.serviceAddress !== undefined || input.wardNo !== undefined || input.bedNo !== undefined;
  if (touchesLocation) {
    const locationType = input.locationType ?? current.locationType;
    const loc = await checkLocation(
      {
        locationType,
        hospitalId: input.hospitalId !== undefined ? input.hospitalId : current.hospitalId,
        serviceAddress: input.serviceAddress !== undefined ? input.serviceAddress : current.serviceAddress,
      },
      patient.address ?? patient.customerAddress,
    );
    Object.assign(set, loc, {
      locationType,
      ...hospitalBed(
        locationType,
        input.wardNo !== undefined ? input.wardNo : current.wardNo,
        input.bedNo !== undefined ? input.bedNo : current.bedNo,
      ),
    });
  }
  if (Object.keys(set).length) await db.update(bookings).set(set).where(eq(bookings.id, bookingId));
  return noteBookingEdit(before, user);
}

// ======================================================================= workflow actions
export async function confirmBooking(bookingId: number, user: CurrentUser, note?: string) {
  await db.transaction(async (tx) => {
    const b = await lockBooking(tx, bookingId);
    assertBranchAccess(user, "bookings.view", b);
    await applyTransition(tx, b, "confirm", user, { confirmedBy: user.id, confirmedAt: new Date() }, note);
  });
  return getBooking(bookingId, user);
}

/** Customer declined (on the call, or a late cancellation). Frees any assigned employee. */
export async function ignoreBooking(bookingId: number, user: CurrentUser, note?: string) {
  await db.transaction(async (tx) => {
    const b = await lockBooking(tx, bookingId);
    assertBranchAccess(user, "bookings.view", b);
    await applyTransition(
      tx,
      b,
      "ignore",
      user,
      { ignoredBy: user.id, ignoredAt: new Date(), employeeId: null, branchId: null },
      note ?? (b.status === "assigned" ? "Cancelled after assignment; employee released" : undefined),
    );
  });
  return getBooking(bookingId, user);
}

/** Free employees for a booking. Branch managers only get their own branch's employees. */
export async function getAvailableForBooking(bookingId: number, user: CurrentUser) {
  const [b] = await db
    .select({
      serviceDate: bookings.serviceDate,
      days: bookings.days,
      deliveredDays: bookings.deliveredDays,
      endDate: bookings.endDate,
      status: bookings.status,
      employeeId: bookings.employeeId,
      branchId: bookings.branchId,
    })
    .from(bookings)
    .where(eq(bookings.id, bookingId));
  if (!b || !canSeeBooking(user, b.branchId)) throw new NotFoundError("Booking");
  if (b.branchId !== null && !canAccessBooking(user, "bookings.assign", b.branchId)) {
    throw new ForbiddenError("This booking belongs to a branch you can't assign for.");
  }
  // Free on EVERY day still to come (this booking itself doesn't count). In service:
  // only the days not delivered yet (the new caregiver takes over from there).
  const from = b.status === "in_service" ? addDays(b.serviceDate, b.deliveredDays) : b.serviceDate;
  const employeesFree = await listAvailableEmployees(from, assignableBranches(user), b.endDate ?? b.serviceDate, bookingId);
  return {
    date: from,
    days: b.days - (b.status === "in_service" ? b.deliveredDays : 0),
    endDate: b.endDate,
    bookingStatus: b.status,
    currentEmployeeId: b.employeeId,
    employees: employeesFree,
  };
}

/**
 * Assign (from confirmed) or reassign (from assigned). Director / call center: an employee of
 * any branch. Branch manager: only an employee of their own branch (and only bookings that are
 * unassigned or already in their branch).
 */
export async function assignEmployee(bookingId: number, employeeId: number, user: CurrentUser, note?: string) {
  await db.transaction(async (tx) => {
    const b = await lockBooking(tx, bookingId);
    assertBranchAccess(user, "bookings.assign", b);
    if ((b.status === "assigned" || b.status === "in_service") && b.employeeId === employeeId) {
      throw new ConflictError("The booking is already assigned to this employee.");
    }
    // In service: the new caregiver takes only the days not delivered yet.
    const inService = b.status === "in_service";
    const firstFree = inService ? addDays(b.serviceDate, b.deliveredDays) : b.serviceDate;
    const emp = await assertEmployeeCanWork(employeeId, firstFree, endDateOf(b.serviceDate, b.days), { tx, excludeBookingId: b.id });
    if (!canAccessBooking(user, "bookings.assign", emp.branchId)) {
      throw new ForbiddenError(`${emp.fullName} belongs to another branch; you can only assign employees of your branches.`);
    }
    let autoNote = note;
    if (!autoNote && (b.status === "assigned" || inService) && b.employeeId) {
      const [prev] = await tx.select({ name: employees.fullName }).from(employees).where(eq(employees.id, b.employeeId));
      autoNote = inService
        ? `Caregiver changed from ${prev?.name ?? "previous employee"} to ${emp.fullName} from day ${b.deliveredDays + 1}`
        : `Reassigned from ${prev?.name ?? "previous employee"} to ${emp.fullName}`;
    }
    // assertEmployeeCanWork checked every day of the booking (employee row locked);
    // the UNIQUE (busy_employee_id, service_date) index is a last safety net → 409.
    await applyTransition(
      tx,
      b,
      inService ? "reassign" : "assign",
      user,
      { employeeId, branchId: emp.branchId, assignedBy: user.id, assignedAt: new Date() },
      autoNote,
    );
  });
  return getBooking(bookingId, user);
}

export async function unassignEmployee(bookingId: number, user: CurrentUser, note?: string) {
  await db.transaction(async (tx) => {
    const b = await lockBooking(tx, bookingId);
    assertBranchAccess(user, "bookings.assign", b);
    await applyTransition(tx, b, "unassign", user, { employeeId: null, branchId: null, assignedBy: null, assignedAt: null }, note);
  });
  return getBooking(bookingId, user);
}

/** The permission must cover the booking's branch (a booking with no branch yet is open to it). */
function assertBranchAccess(user: CurrentUser, permission: ScopedPermission, b: Booking) {
  if (b.branchId !== null && !canAccessBooking(user, permission, b.branchId)) throw new ForbiddenError("This booking belongs to another branch.");
}

/**
 * Delivery = the caregiver arrived at the patient and care started (one call per visit).
 *
 *  - `days`: how many of the next undelivered days to mark ("all" = the rest of the session).
 *    Days are delivered in order: day 1, then day 2, … ("Select all days" on day 1 marks them all).
 *  - The FIRST delivery is the real start: start time = now, and if it's later than the booked
 *    date the whole session moves to start today (same number of days; the caregiver must be
 *    free on the new days). It can't be before the booked date.
 *  - Every delivered day is stored (booking_days) with the caregiver who works it.
 *  - Status: some days → in_service; all days → delivered + invoice (package price × days).
 */
export const DeliverSchema = z.object({
  days: z.union([z.literal("all"), z.coerce.number().int().min(1).max(MAX_BOOKING_DAYS)]).default("all"),
  note: optText(255),
});

export async function deliverBooking(bookingId: number, user: CurrentUser, input: { days?: number | "all"; note?: string } = {}) {
  const invoiceId = await db.transaction(async (tx) => {
    const b = await lockBooking(tx, bookingId);
    assertBranchAccess(user, "bookings.deliver", b);
    assertCan(b, "deliver");
    if (!b.employeeId) throw new ConflictError(`Booking ${b.bookingNo} has no caregiver assigned.`);
    const remaining = b.days - b.deliveredDays;
    const count = input.days === undefined || input.days === "all" ? remaining : input.days;
    if (count < 1 || count > remaining) {
      throw new AppError(`Booking ${b.bookingNo} has ${remaining} day${remaining === 1 ? "" : "s"} left to deliver.`);
    }

    const now = new Date();
    const t = today();
    let start = b.serviceDate;
    const set: Partial<typeof bookings.$inferInsert> = {};
    if (b.deliveredDays === 0) {
      // First delivery: the real start.
      if (t < b.serviceDate) {
        throw new AppError(`Booking ${b.bookingNo} starts on ${b.serviceDate}; it can be delivered from that day. Change the date first to start earlier.`);
      }
      if (t > b.serviceDate) {
        // Delivered later than booked: the session moves to start today.
        await assertEmployeeCanWork(b.employeeId, t, endDateOf(t, b.days), { tx, excludeBookingId: b.id });
        start = t;
        set.serviceDate = t;
      }
      Object.assign(set, { startedAt: now, startTime: lkTime(now) });
    }

    const from = b.deliveredDays + 1;
    await tx.insert(bookingDays).values(
      Array.from({ length: count }, (_, i) => ({
        bookingId: b.id,
        dayNo: from + i,
        serviceDate: addDays(start, from + i - 1),
        employeeId: b.employeeId,
        deliveredAt: now,
        deliveredBy: user.id,
      })),
    );
    const delivered = b.deliveredDays + count;
    set.deliveredDays = delivered;
    const dayText = count === 1 ? `Day ${from}` : `Days ${from}-${delivered}`;
    const autoNote = input.note ?? `${dayText} of ${b.days} delivered`;

    if (delivered < b.days) {
      // Care continues: first delivery → in service; later ones just add days.
      if (b.status === "assigned") await applyTransition(tx, b, "start", user, set, autoNote);
      else {
        await tx.update(bookings).set(set).where(eq(bookings.id, b.id));
        noteActivity({
          action: "bookings.deliver",
          summary: `Delivered ${dayText} of ${b.days} for ${b.bookingNo}${input.note ? ` — "${input.note}"` : ""}`,
          entity: { type: "booking", id: b.id, ref: b.bookingNo },
          changes: [{ field: "deliveredDays", label: "Days delivered", from: String(b.deliveredDays), to: String(delivered) }],
          branchId: b.branchId,
        });
      }
      return null;
    }
    await applyTransition(tx, b, "deliver", user, { ...set, deliveredBy: user.id, deliveredAt: now }, autoNote);
    return createInvoice(tx, b, b.days, user);
  });
  const booking = await getBooking(bookingId, user);
  return { booking, invoiceId };
}

/**
 * The patient no longer needs care: the session ends after the days delivered so far,
 * and the invoice is for those days only.
 */
export async function endBookingEarly(bookingId: number, user: CurrentUser, note?: string) {
  const invoiceId = await db.transaction(async (tx) => {
    const b = await lockBooking(tx, bookingId);
    assertBranchAccess(user, "bookings.deliver", b);
    assertCan(b, "endEarly");
    const planned = b.days;
    const n = b.deliveredDays;
    await applyTransition(
      tx,
      b,
      "endEarly",
      user,
      { days: n, deliveredBy: user.id, deliveredAt: new Date() },
      note ? `Ended early after ${n} of ${planned} days: ${note}` : `Ended early after ${n} of ${planned} days`,
    );
    return createInvoice(tx, b, n, user);
  });
  const booking = await getBooking(bookingId, user);
  return { booking, invoiceId };
}

/** Invoice for `qty` days at the booking's package price. */
async function createInvoice(tx: Tx, b: Booking, qty: number, user: CurrentUser) {
  const invoiceNo = await nextNumber(tx, "invoice");
  const amount = (Number(b.rate) * qty).toFixed(2);
  const [res] = await tx.insert(invoices).values({
    invoiceNo,
    bookingId: b.id,
    customerId: b.customerId,
    branchId: b.branchId!, // set on assignment
    invoiceDate: today(),
    rate: b.rate,
    qty: qty.toFixed(2),
    amount,
    createdBy: user.id,
  });
  noteActivity({
    action: "bookings.deliver",
    module: "invoices",
    summary: `Created invoice ${invoiceNo} for ${b.bookingNo} · Rs. ${amount}${qty !== b.days ? ` (${qty} of ${b.days} days)` : ""}`,
    entity: { type: "invoice", id: res.insertId, ref: invoiceNo },
    branchId: b.branchId,
  });
  return res.insertId;
}
