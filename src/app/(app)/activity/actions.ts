"use server";

import * as z from "zod";
import { openWithTicket, unlockActivityLog } from "@/features/activity/lock";
import { requirePermission } from "@/lib/dal";
import { AppError } from "@/lib/errors";

/** The dot-matrix password screen sends the password here (checked on the server). */
export async function unlockActivityAction(password: unknown): Promise<{ ok: true; ticket: string } | { ok: false; error: string }> {
  const user = await requirePermission("activity.view");
  const parsed = z.string().min(1).max(100).safeParse(password);
  if (!parsed.success) return { ok: false, error: "Type the password." };
  try {
    return { ok: true, ticket: await unlockActivityLog(user, parsed.data) };
  } catch (e) {
    if (e instanceof AppError) return { ok: false, error: e.message };
    console.error(e);
    return { ok: false, error: "Something went wrong. Please try again." };
  }
}

/** After the welcome screen: trades the one-time ticket for the unlock cookie (the page then shows the log). */
export async function openActivityAction(ticket: unknown): Promise<{ ok: boolean }> {
  const user = await requirePermission("activity.view");
  if (typeof ticket !== "string" || ticket.length > 2000) return { ok: false };
  return { ok: await openWithTicket(user, ticket) };
}
