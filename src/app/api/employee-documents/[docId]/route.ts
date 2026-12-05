import { getDocumentImage, removeDocument } from "@/features/employees/documents";
import { api, toId } from "@/lib/api";

/** GET /api/employee-documents/:docId   the image (JPEG/PNG). ?download=1 → saved as a file. */
export const GET = api<{ docId: string }>({ permission: ["employees.view", "employees.edit", "employees.print", "employees.register"] }, async ({ req, params, user }) => {
  const d = await getDocumentImage(toId(params.docId, "Document"), user);
  const headers: Record<string, string> = { "Content-Type": d.mime, "Cache-Control": "private, max-age=86400", "X-Content-Type-Options": "nosniff" };
  if (new URL(req.url).searchParams.get("download")) headers["Content-Disposition"] = `attachment; filename="${d.docKey}-${d.id}.${d.mime === "image/png" ? "png" : "jpg"}"`;
  return new Response(new Uint8Array(d.data), { headers });
});

/** DELETE /api/employee-documents/:docId   removes the image (the document is unticked when none are left). */
export const DELETE = api<{ docId: string }>({ permission: ["employees.register", "employees.edit"] }, async ({ params, user }) =>
  removeDocument(toId(params.docId, "Document"), user),
);
