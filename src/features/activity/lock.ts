import "server-only";
import { scrypt as scryptCb, randomBytes, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { SignJWT, jwtVerify } from "jose";
import { cookies, headers } from "next/headers";
import { logActivity } from "@/lib/activity";
import type { CurrentUser } from "@/lib/dal";
import { AppError } from "@/lib/errors";
import { clearFailures, isLocked, recordFailure } from "@/lib/rate-limit";

/**
 * Activity Log lock: a second password, asked every time the page is opened.
 *
 * - The password is never in the code: .env.local holds only its scrypt hash
 *     ACTIVITY_LOG_PASSWORD_HASH=scrypt:<salt>:<hash>      (make one: npm run activity-password -- "…")
 *   No hash set → the log stays locked ("not set up").
 * - The right password gives this user a signed, httpOnly cookie for a short while; the page
 *   removes it as soon as the user leaves or reloads, so the next visit asks again.
 * - 5 wrong tries → locked for 15 minutes (per user). Every try is written to the Activity log.
 */

const scrypt = promisify(scryptCb) as (pw: string, salt: Buffer, len: number) => Promise<Buffer>;
export const ACTIVITY_LOCK_COOKIE = "cl_actlog";
const UNLOCK_MINUTES = 30; // safety cap; normally removed when the page is left
const KEY_LEN = 32;

/** Name shown in "Welcome to the Activity Log …" (the key holder). */
export const activityOwnerName = () => process.env.ACTIVITY_LOG_OWNER_NAME?.trim() || "Arunalu";

export async function hashActivityPassword(password: string) {
  const salt = randomBytes(16);
  const hash = await scrypt(password, salt, KEY_LEN);
  return `scrypt:${salt.toString("hex")}:${hash.toString("hex")}`;
}

export const activityLockReady = () => /^scrypt:[0-9a-f]{32}:[0-9a-f]{64}$/.test(process.env.ACTIVITY_LOG_PASSWORD_HASH?.trim() ?? "");

async function passwordMatches(password: string) {
  const stored = process.env.ACTIVITY_LOG_PASSWORD_HASH?.trim() ?? "";
  const [, saltHex, hashHex] = stored.split(":");
  if (!activityLockReady()) return false;
  const got = await scrypt(password, Buffer.from(saltHex, "hex"), KEY_LEN);
  return timingSafeEqual(got, Buffer.from(hashHex, "hex"));
}

function key() {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) throw new Error("SESSION_SECRET must be set in .env.local and be at least 32 characters long.");
  return new TextEncoder().encode(secret);
}

/**
 * True when this user typed the right password a moment ago (cookie still valid) AND this is an
 * in-app request (filter, paging, the refresh after unlocking). A full page load — reload,
 * new tab, typed address — always shows the lock screen again.
 */
export async function isActivityUnlocked(user: CurrentUser) {
  const h = await headers();
  const fullPageLoad = h.get("sec-fetch-dest") === "document" || (!h.get("sec-fetch-dest") && (h.get("accept") ?? "").includes("text/html"));
  if (fullPageLoad) return false;
  const token = (await cookies()).get(ACTIVITY_LOCK_COOKIE)?.value;
  if (!token || !activityLockReady()) return false;
  try {
    const { payload } = await jwtVerify(token, key(), { algorithms: ["HS256"] });
    return payload.typ === "activity-unlock" && payload.uid === user.id;
  } catch {
    return false;
  }
}

/** Checks the password; on success returns a one-time ticket. Throws a friendly error otherwise. */
export async function unlockActivityLog(user: CurrentUser, password: string) {
  const limitKey = `activity-lock:${user.id}`;
  const fail = async (reason: string, message: string, status = 401): Promise<never> => {
    await logActivity({ user, action: "activity.view", module: "activity", result: "failed", summary: `Activity Log not opened: ${reason}`, error: message });
    throw new AppError(message, status);
  };

  if (!activityLockReady()) throw new AppError("The Activity Log password is not set up on the server yet.", 503);
  if (isLocked(limitKey)) await fail("too many wrong passwords", "Too many wrong passwords. Try again in 15 minutes.", 429);
  if (!(await passwordMatches(password))) {
    recordFailure(limitKey);
    if (isLocked(limitKey)) await fail("wrong password — locked for 15 minutes", "Too many wrong passwords. Try again in 15 minutes.", 429);
    await fail("wrong password", "Wrong password.");
  }
  clearFailures(limitKey);
  await logActivity({ user, action: "activity.view", module: "activity", summary: "Opened the Activity Log (password accepted)" });
  // A one-time ticket: the page shows the welcome first, then trades it for the unlock cookie.
  return new SignJWT({ typ: "activity-ticket", uid: user.id }).setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime("60s").sign(key());
}

/** Second step after the welcome: a valid ticket for this user sets the unlock cookie. */
export async function openWithTicket(user: CurrentUser, ticket: string) {
  try {
    const { payload } = await jwtVerify(ticket, key(), { algorithms: ["HS256"] });
    if (payload.typ !== "activity-ticket" || payload.uid !== user.id) return false;
  } catch {
    return false;
  }
  const token = await new SignJWT({ typ: "activity-unlock", uid: user.id })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${UNLOCK_MINUTES}m`)
    .sign(key());
  (await cookies()).set(ACTIVITY_LOCK_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production" && process.env.COOKIE_SECURE !== "false",
    sameSite: "strict",
    path: "/",
    maxAge: UNLOCK_MINUTES * 60,
  });
  return true;
}

export async function lockActivityLog() {
  (await cookies()).delete(ACTIVITY_LOCK_COOKIE);
}
