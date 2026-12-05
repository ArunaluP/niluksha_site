import "server-only";
import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import * as z from "zod";
import { db } from "@/db";
import { roles, users } from "@/db/schema";
import { AppError } from "@/lib/errors";
import { clearFailures, isLocked, recordFailure } from "@/lib/rate-limit";
import { createSession } from "@/lib/session";
import { logActivity } from "@/lib/activity";

export const LoginSchema = z.object({
  email: z.email({ error: "Enter a valid email." }).trim().toLowerCase(),
  password: z.string().min(1, { error: "Enter your password." }),
});

/** Wrong passwords in a row before the account is locked, and for how long. */
export const MAX_FAILED_LOGINS = 5;
export const LOCK_MINUTES = 15;

// A real bcrypt hash used when the email doesn't exist, so the response takes
// the same time either way (attackers can't tell which emails are registered).
const DUMMY_HASH = "$2b$10$NzZH9.46y7p4Iq2/RZqHt.vhlzh2WkZWyzsUEIzV0RyEQTn4z.ei.";

const lockedMessage = (until: Date) => {
  const mins = Math.max(1, Math.ceil((until.getTime() - Date.now()) / 60000));
  return `This account is locked after ${MAX_FAILED_LOGINS} wrong passwords. Try again in ${mins} minute${mins > 1 ? "s" : ""}, or ask the administrator to unlock it.`;
};

/**
 * Checks email + password, creates the session cookie, returns the user.
 * 5 wrong passwords in a row lock the account for 15 minutes (stored on the user, so the
 * Users page shows it and the administrator can unlock it). Unknown emails are limited in memory.
 */
/** Activity log row for a refused login, then the error. */
async function refuse(
  who: { id: number; name: string; email: string } | { id: null; name: null; email: string },
  reason: string,
  err: AppError,
): Promise<never> {
  await logActivity({ user: who, action: "auth.login", result: "failed", summary: `Login refused: ${reason}`, error: err.message });
  throw err;
}

/** Logout: writes the Activity log row (call before the cookie is cleared). */
export async function logLogout(user: { id: number; name: string; email: string } | null) {
  if (user) await logActivity({ user, action: "auth.logout", summary: "Logged out", entity: { type: "user", id: user.id, ref: user.email } });
}

export async function loginWithPassword(email: string, password: string) {
  const anon = { id: null, name: null, email } as const;
  if (isLocked(email)) await refuse(anon, "too many failed attempts", new AppError("Too many failed attempts. Try again in 15 minutes.", 429));

  const [user] = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      passwordHash: users.passwordHash,
      isActive: users.isActive,
      lockedUntil: users.lockedUntil,
      failedLogins: users.failedLogins,
      roleName: roles.name,
      roleActive: roles.isActive,
    })
    .from(users)
    .innerJoin(roles, eq(roles.id, users.roleId))
    .where(eq(users.email, email))
    .limit(1);

  if (user?.lockedUntil && user.lockedUntil > new Date()) await refuse(user, "account is locked", new AppError(lockedMessage(user.lockedUntil), 429));

  const passwordOk = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);
  if (!user) {
    recordFailure(email);
    return refuse(anon, "unknown e-mail", new AppError("Invalid email or password.", 401));
  }
  if (!passwordOk) {
    // Count the failure; the 5th one in a row locks the account (and starts counting again).
    const failures = user.failedLogins + 1;
    if (failures >= MAX_FAILED_LOGINS) {
      const until = new Date(Date.now() + LOCK_MINUTES * 60_000);
      await db.update(users).set({ failedLogins: 0, lockedUntil: until }).where(eq(users.id, user.id));
      return refuse(user, `wrong password ${failures} times — account locked for ${LOCK_MINUTES} minutes`, new AppError(lockedMessage(until), 429));
    }
    await db.update(users).set({ failedLogins: failures }).where(eq(users.id, user.id));
    return refuse(user, `wrong password (${failures} of ${MAX_FAILED_LOGINS})`, new AppError("Invalid email or password.", 401));
  }
  if (!user.isActive) await refuse(user, "account is disabled", new AppError("This account is disabled. Contact the administrator.", 403));
  if (!user.roleActive)
    await refuse(user, `role "${user.roleName}" is disabled`, new AppError(`The role "${user.roleName}" is disabled. Contact the administrator.`, 403));

  clearFailures(email);
  await createSession({ userId: user.id });
  await db.update(users).set({ lastLoginAt: new Date(), failedLogins: 0, lockedUntil: null }).where(eq(users.id, user.id));
  await logActivity({ user, action: "auth.login", summary: `Logged in (${user.roleName})`, entity: { type: "user", id: user.id, ref: user.email } });

  return { id: user.id, name: user.name, email: user.email, role: user.roleName };
}
