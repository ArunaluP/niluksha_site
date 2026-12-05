import "server-only";
import { and, asc, count, eq } from "drizzle-orm";
import * as z from "zod";
import { noteActivity } from "@/lib/activity";
import { db, type Tx } from "@/db";
import { employeeDocuments, employees, users } from "@/db/schema";
import type { CurrentUser } from "@/lib/dal";
import { AppError, NotFoundError } from "@/lib/errors";
import { id } from "@/lib/validation";
import { DOC_IMAGE_MAX_BYTES, DOC_IMAGES_MAX, DOCUMENTS, type DocumentKey } from "./registration";
import { getEmployee } from "./service";

const DOC_KEYS = DOCUMENTS.map((d) => d.key) as [DocumentKey, ...DocumentKey[]];
const labelOf = (k: DocumentKey) => DOCUMENTS.find((d) => d.key === k)!.label;

/** See: anyone who can view (or edit / print / register) the employee. Upload / remove: register or edit. */
const SEE = ["employees.view", "employees.edit", "employees.print", "employees.register"] as const;
const CHANGE = ["employees.register", "employees.edit"] as const;

export const DocumentUploadSchema = z.object({
  docKey: z.enum(DOC_KEYS, { error: "Unknown document." }),
  image: z.string().regex(/^data:image\/(jpeg|png);base64,[A-Za-z0-9+/=]+$/, { error: "Choose a JPG or PNG image." }),
});

/** The document images of an employee (no image bytes), oldest first. */
export async function listDocuments(employeeId: number, user: CurrentUser) {
  await getEmployee(employeeId, user, [...SEE]);
  return db
    .select({ id: employeeDocuments.id, docKey: employeeDocuments.docKey, createdAt: employeeDocuments.createdAt, uploadedByName: users.name })
    .from(employeeDocuments)
    .leftJoin(users, eq(users.id, employeeDocuments.uploadedBy))
    .where(eq(employeeDocuments.employeeId, employeeId))
    .orderBy(asc(employeeDocuments.docKey), asc(employeeDocuments.id));
}

/** One image (bytes), with the same branch rules as the employee. */
export async function getDocumentImage(docId: number, user: CurrentUser) {
  const [d] = await db.select().from(employeeDocuments).where(eq(employeeDocuments.id, docId));
  if (!d) throw new NotFoundError("Document");
  await getEmployee(d.employeeId, user, [...SEE]);
  return d;
}

/** Ticked while the document has at least one image. */
async function syncTick(tx: Tx, employeeId: number, docKey: DocumentKey) {
  const [{ n }] = await tx
    .select({ n: count() })
    .from(employeeDocuments)
    .where(and(eq(employeeDocuments.employeeId, employeeId), eq(employeeDocuments.docKey, docKey)));
  await tx.update(employees).set({ [docKey]: n > 0 }).where(eq(employees.id, employeeId));
}

export async function addDocument(employeeId: number, input: z.infer<typeof DocumentUploadSchema>, user: CurrentUser) {
  const emp = await getEmployee(employeeId, user, [...CHANGE]);
  const [, mime, b64] = input.image.match(/^data:(image\/(?:jpeg|png));base64,(.+)$/)!;
  const data = Buffer.from(b64, "base64");
  const ok = mime === "image/jpeg" ? data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff : data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  if (!ok) throw new AppError("The file is not a valid image.");
  if (data.length > DOC_IMAGE_MAX_BYTES) throw new AppError(`The image is too large (max ${Math.round(DOC_IMAGE_MAX_BYTES / 1024)} KB).`);
  return db.transaction(async (tx) => {
    // lock the employee row so two uploads at once can't pass the limit
    await tx.select({ id: employees.id }).from(employees).where(eq(employees.id, employeeId)).for("update");
    const [{ n }] = await tx
      .select({ n: count() })
      .from(employeeDocuments)
      .where(and(eq(employeeDocuments.employeeId, employeeId), eq(employeeDocuments.docKey, input.docKey)));
    if (n >= DOC_IMAGES_MAX) throw new AppError(`${labelOf(input.docKey)}: up to ${DOC_IMAGES_MAX} images.`);
    const [res] = await tx.insert(employeeDocuments).values({ employeeId, docKey: input.docKey, mime, data, uploadedBy: user.id });
    await syncTick(tx, employeeId, input.docKey);
    noteActivity({
      summary: `Added an image to ${labelOf(input.docKey)} of ${emp.empNo} ${emp.fullName}`,
      entity: { type: "employee", id: emp.id, ref: emp.empNo },
      branchId: emp.branchId,
    });
    return { id: res.insertId, docKey: input.docKey };
  });
}

export async function removeDocument(docId: number, user: CurrentUser) {
  const [d] = await db.select({ employeeId: employeeDocuments.employeeId, docKey: employeeDocuments.docKey }).from(employeeDocuments).where(eq(employeeDocuments.id, docId));
  if (!d) throw new NotFoundError("Document");
  const emp = await getEmployee(d.employeeId, user, [...CHANGE]);
  await db.transaction(async (tx) => {
    await tx.delete(employeeDocuments).where(eq(employeeDocuments.id, docId));
    await syncTick(tx, d.employeeId, d.docKey as DocumentKey);
  });
  noteActivity({
    summary: `Removed an image from ${labelOf(d.docKey as DocumentKey)} of ${emp.empNo} ${emp.fullName}`,
    entity: { type: "employee", id: emp.id, ref: emp.empNo },
    branchId: emp.branchId,
  });
  return { id: docId };
}

export const documentIdSchema = z.object({ id });
