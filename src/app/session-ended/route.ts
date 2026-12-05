import { NextResponse, type NextRequest } from "next/server";
import { deleteSession } from "@/lib/session";

/**
 * GET /session-ended — the session is no longer valid (user or role disabled, user removed):
 * clear the cookie, then show the login page with a short note.
 */
export async function GET(req: NextRequest) {
  await deleteSession();
  return NextResponse.redirect(new URL("/login?ended=1", req.nextUrl));
}
