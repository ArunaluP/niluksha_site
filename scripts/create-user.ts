/**
 * Create (or reset) a login from the terminal.
 *
 *   npm run create-user -- --email admin@company.lk --name "System Admin" --password "Admin@1234"
 *   npm run create-user -- --email mgr@company.lk --name "Kadawatha Manager" --password "Pass@1234" --role "Branch Manager" --branch 1
 *
 * --role is a role name (default: Super Admin). --branch (repeatable or "1,2") sets the user's branches.
 * If the email already exists, its password/role/branches are updated, and the account is
 * enabled and unlocked (handy if you forget a password).
 */
import bcrypt from "bcryptjs";
import { asc, eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/mysql2";
import mysql from "mysql2/promise";
import { parseArgs } from "node:util";
import { roles, userBranches, users } from "../src/db/schema";

async function main() {
  const { values } = parseArgs({
    options: {
      email: { type: "string" },
      name: { type: "string" },
      password: { type: "string" },
      role: { type: "string" },
      branch: { type: "string", multiple: true },
    },
  });

  const email = values.email?.trim().toLowerCase();
  if (!email || !values.name || !values.password) {
    throw new Error('Usage: npm run create-user -- --email a@b.lk --name "Name" --password "Secret123" [--role "Role name"] [--branch 1]');
  }
  if (values.password.length < 8) throw new Error("Password must be at least 8 characters.");
  const branchIds = [...new Set((values.branch ?? []).flatMap((b) => b.split(",")).map(Number).filter((n) => Number.isInteger(n) && n > 0))];

  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is missing. Check .env.local");
  const pool = mysql.createPool({ uri: process.env.DATABASE_URL, timezone: "Z" });
  // times are stored in UTC (created_at is filled by MySQL)
  pool.on("connection", (conn) => {
    conn.query("SET time_zone = '+00:00'");
  });
  const db = drizzle(pool);

  const allRoles = await db.select({ id: roles.id, name: roles.name, isSuperAdmin: roles.isSuperAdmin }).from(roles).orderBy(asc(roles.id));
  const role = values.role
    ? allRoles.find((r) => r.name.toLowerCase() === values.role!.trim().toLowerCase())
    : allRoles.find((r) => r.isSuperAdmin);
  if (!role) throw new Error(`--role must be one of: ${allRoles.map((r) => `"${r.name}"`).join(", ")}`);

  const passwordHash = await bcrypt.hash(values.password, 10);
  const [existing] = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);

  let userId: number;
  if (existing) {
    userId = existing.id;
    await db
      .update(users)
      .set({ name: values.name, passwordHash, roleId: role.id, isActive: true, failedLogins: 0, lockedUntil: sql`NULL` })
      .where(eq(users.id, userId));
    console.log(`✔ Updated user #${userId} (${email}) — role: ${role.name}`);
  } else {
    const [res] = await db.insert(users).values({ name: values.name, email, passwordHash, roleId: role.id });
    userId = res.insertId;
    console.log(`✔ Created user #${userId} (${email}) — role: ${role.name}`);
  }
  if (values.branch) {
    await db.delete(userBranches).where(eq(userBranches.userId, userId));
    if (branchIds.length) await db.insert(userBranches).values(branchIds.map((branchId) => ({ userId, branchId })));
    console.log(`  branches: ${branchIds.join(", ") || "none"}`);
  }
  await pool.end();
}

main().catch((err) => {
  console.error("✖", err instanceof Error ? err.message : err);
  process.exit(1);
});
