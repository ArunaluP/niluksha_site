import { addDocument, DocumentUploadSchema, listDocuments } from "@/features/employees/documents";
import { api, readBody, toId } from "@/lib/api";

/** GET /api/employees/:id/documents   the document images (no bytes): [{ id, docKey, createdAt, uploadedByName }] */
export const GET = api<{ id: string }>({ permission: ["employees.view", "employees.edit", "employees.print", "employees.register"] }, async ({ params, user }) =>
  listDocuments(toId(params.id, "Employee"), user),
);

/**
 * POST /api/employees/:id/documents   { docKey: "docNicCopy", image: "data:image/jpeg;base64,…" }
 * Adds one image (up to 5 per document, max 700 KB); the document becomes ticked.
 */
export const POST = api<{ id: string }>({ permission: ["employees.register", "employees.edit"] }, async ({ req, params, user }) =>
  addDocument(toId(params.id, "Employee"), await readBody(req, DocumentUploadSchema), user),
);
