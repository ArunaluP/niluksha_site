import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import { headers } from "next/headers";
import { db } from "@/db";
import { activityLogs, type ActivityChange } from "@/db/schema";
import type { Permission } from "./permission-catalog";

/**
 * Activity log — who did what, in which module, and when (table activity_logs).
 *
 * How it records "every action":
 *   - protectedAction(...) and api(...) wrap each change in `withActivity()`. When the
 *     handler finishes, one row is written: result "ok", or "failed" with the error.
 *   - Services describe what they did with `noteActivity({ summary, entity, changes })`
 *     ("Assigned BK-2026-00017 to EMP-0012 Kamal Perera"). If a service doesn't, the row
 *     still says which permission was used.
 *   - Read-only calls (GET, searches) are only logged when they note something (exports,
 *     PDFs, prints).
 *   - Logins (ok / failed / locked) and logouts are written by the auth code with logActivity().
 *
 * Logging never breaks the user's action: a failed insert is printed to the server log only.
 */

export type ActivityEntity = { type: string; id?: number | null; ref?: string | null };

export type ActivityNote = {
  summary: string;
  /** Defaults to the permission the call was made with. */
  action?: string;
  module?: string;
  entity?: ActivityEntity;
  changes?: ActivityChange[];
  /** The branch the record belongs to (the Activity Log page is filtered by branch). */
  branchId?: number | null;
};

type Actor = { id: number; name: string; email: string } | null;
type Store = { notes: ActivityNote[] };
const store = new AsyncLocalStorage<Store>();

/** Called by services: describes the action that is running (any number per call). */
export function noteActivity(note: ActivityNote) {
  store.getStore()?.notes.push(note);
}

/** "bookings.assign" → "bookings"; "auth.login" → "auth". */
export const moduleOf = (action: string) => action.split(".")[0];

/**
 * Runs `fn` and logs it. `always` = log even when the service noted nothing (changes);
 * otherwise only noted actions are logged (reads such as exports and PDFs).
 */
export async function withActivity<T>(
  meta: { user: Actor; permission?: Permission | readonly Permission[]; fallback: string; always: boolean },
  fn: () => Promise<T>,
): Promise<T> {
  const ctx: Store = { notes: [] };
  const permission = typeof meta.permission === "string" ? meta.permission : meta.permission?.[0];
  try {
    const result = await store.run(ctx, fn);
    if (ctx.notes.length || meta.always) await writeNotes(meta.user, permission, meta.fallback, ctx.notes, "ok");
    return result;
  } catch (err) {
    if (!isRedirect(err) && (ctx.notes.length || meta.always)) {
      await writeNotes(meta.user, permission, meta.fallback, ctx.notes, "failed", errorText(err));
    }
    throw err;
  }
}

/** One row, outside a wrapped call (logins, logouts, denied requests). */
export async function logActivity(
  row: ActivityNote & { action: string; user: Actor | { id: null; name: string | null; email: string }; result?: "ok" | "failed" | "denied"; error?: string },
) {
  await insert([
    {
      ...base(row.user),
      ...(await requestInfo()),
      module: row.module ?? moduleOf(row.action),
      action: row.action,
      result: row.result ?? "ok",
      summary: clip(row.summary, 500),
      entityType: row.entity?.type ?? null,
      entityId: row.entity?.id ?? null,
      entityRef: row.entity?.ref ?? null,
      changes: row.changes?.length ? row.changes : null,
      error: row.error ? clip(row.error, 255) : null,
      branchId: row.branchId ?? null,
    },
  ]);
}

async function writeNotes(user: Actor, permission: string | undefined, fallback: string, notes: ActivityNote[], result: "ok" | "failed", error?: string) {
  const info = await requestInfo();
  const list = notes.length ? notes : [{ summary: fallback }];
  await insert(
    list.map((n) => {
      const action = n.action ?? permission ?? "other";
      return {
        ...base(user),
        ...info,
        module: n.module ?? moduleOf(action),
        action,
        result,
        summary: clip(n.summary, 500),
        entityType: n.entity?.type ?? null,
        entityId: n.entity?.id ?? null,
        entityRef: n.entity?.ref ?? null,
        changes: n.changes?.length ? n.changes : null,
        error: error ? clip(error, 255) : null,
        branchId: n.branchId ?? null,
      };
    }),
  );
}

async function insert(rows: (typeof activityLogs.$inferInsert)[]) {
  try {
    if (rows.length) await db.insert(activityLogs).values(rows);
  } catch (e) {
    console.error("[activity] could not write the activity log:", (e as Error).message);
  }
}

const base = (u: Actor | { id: null; name: string | null; email: string }) => ({
  userId: u?.id ?? null,
  userName: u?.name ? clip(u.name, 120) : null,
  userEmail: u?.email ? clip(u.email, 190) : null,
});

async function requestInfo() {
  try {
    const h = await headers();
    const ip = (h.get("x-forwarded-for")?.split(",")[0] || h.get("x-real-ip") || "").trim().replace(/^::ffff:/, "");
    return { ip: ip ? clip(ip, 45) : null, userAgent: h.get("user-agent") ? clip(h.get("user-agent")!, 255) : null };
  } catch {
    return { ip: null, userAgent: null }; // outside a request (scripts)
  }
}

const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + "…" : s);
const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));
/** redirect() / notFound() are thrown on purpose by Next.js — not failures. */
const isRedirect = (e: unknown) =>
  typeof (e as { digest?: unknown })?.digest === "string" && /^NEXT_(REDIRECT|HTTP_ERROR_FALLBACK|NOT_FOUND)/.test((e as { digest: string }).digest);

// ---------------------------------------------------------------------------
// "What changed" helper
// ---------------------------------------------------------------------------

type Value = string | number | boolean | Date | null | undefined;

const show = (v: Value): string | null => {
  if (v === null || v === undefined || v === "") return null;
  if (v instanceof Date) return v.toISOString().slice(0, 16).replace("T", " ");
  if (typeof v === "boolean") return v ? "Yes" : "No";
  return String(v);
};

/**
 * Compares `before` with the fields being saved and returns only what changed.
 *   diff(before, input, { phone: "Phone", status: "Status" })
 * Fields not in `labels` are ignored, so secrets (passwords) are never logged.
 * Values are clipped to 200 characters.
 */
export function diff(before: Record<string, unknown> | null | undefined, after: Record<string, unknown>, labels: Record<string, string>): ActivityChange[] {
  const out: ActivityChange[] = [];
  for (const [field, label] of Object.entries(labels)) {
    if (!(field in after)) continue; // not part of this save
    const from = show(before?.[field] as Value);
    const to = show(after[field] as Value);
    if (from === to || (from !== null && to !== null && from.trim() !== "" && !isNaN(+from) && !isNaN(+to) && +from === +to)) continue;
    out.push({ field, label, from: from && clip(from, 200), to: to && clip(to, 200) });
  }
  return out;
}
