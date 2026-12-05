import "server-only";
import bcrypt from "bcryptjs";
import { and, asc, count, eq, inArray, like, ne, or, type SQL } from "drizzle-orm";
import * as z from "zod";
import { diff, noteActivity } from "@/lib/activity";
import { db } from "@/db";
import { branches, roles, userBranches, users } from "@/db/schema";
import { roleNeedsBranches } from "@/features/roles/service";
import type { CurrentUser } from "@/lib/dal";
import { AppError, NotFoundError } from "@/lib/errors";
import { id, optText, queryBool, reqText } from "@/lib/validation";

const password = z.string().min(8, { error: "Password must be at least 8 characters." }).max(72);
const branchIds = z.array(id).max(200);

export const UserCreateSchema = z.object({
  name: reqText(120, "Name"),
  email: z.email({ error: "Enter a valid email." }).trim().toLowerCase(),
  password,
  roleId: id,
  /** The user's branches — needed when the role has a Branch-wise permission. */
  branchIds: branchIds.optional(),
});

export const UserUpdateSchema = z.object({
  name: reqText(120, "Name").optional(),
  email: z.email({ error: "Enter a valid email." }).trim().toLowerCase().optional(),
  roleId: id.optional(),
  branchIds: branchIds.optional(),
  isActive: z.boolean().optional(),
});

/** Super Admin sets a new password for a user (no need to know the old one). */
export const PasswordResetSchema = z.object({ password });

export const UserListQuery = z.object({
  roleId: id.optional(),
  search: optText(100),
  active: queryBool.optional(),
});

const userColumns = {
  id: users.id,
  name: users.name,
  email: users.email,
  roleId: users.roleId,
  roleName: roles.name,
  roleActive: roles.isActive,
  isSuperAdmin: roles.isSuperAdmin,
  isActive: users.isActive,
  lastLoginAt: users.lastLoginAt,
  failedLogins: users.failedLogins,
  lockedUntil: users.lockedUntil,
  createdAt: users.createdAt,
}; // never select password_hash here

type Row = { id: number; lockedUntil: Date | null };
/** Adds each user's branches and whether the account is locked right now. */
async function withBranches<T extends Row>(rows: T[]) {
  const ids = rows.map((r) => r.id);
  const links = ids.length
    ? await db
        .select({ userId: userBranches.userId, id: branches.id, name: branches.name })
        .from(userBranches)
        .innerJoin(branches, eq(branches.id, userBranches.branchId))
        .where(inArray(userBranches.userId, ids))
        .orderBy(asc(branches.name))
    : [];
  const now = new Date();
  return rows.map((r) => ({
    ...r,
    branches: links.filter((l) => l.userId === r.id).map(({ id: bid, name }) => ({ id: bid, name })),
    locked: !!r.lockedUntil && r.lockedUntil > now,
  }));
}

export async function listUsers(q: z.infer<typeof UserListQuery>) {
  const where: (SQL | undefined)[] = [];
  if (q.roleId) where.push(eq(users.roleId, q.roleId));
  if (q.active !== undefined) where.push(eq(users.isActive, q.active));
  if (q.search) where.push(or(like(users.name, `%${q.search}%`), like(users.email, `%${q.search}%`)));
  const rows = await db
    .select(userColumns)
    .from(users)
    .innerJoin(roles, eq(roles.id, users.roleId))
    .where(and(...where))
    .orderBy(asc(users.name));
  return withBranches(rows);
}

export async function getUser(userId: number) {
  const [row] = await db.select(userColumns).from(users).innerJoin(roles, eq(roles.id, users.roleId)).where(eq(users.id, userId));
  if (!row) throw new NotFoundError("User");
  return (await withBranches([row]))[0];
}

async function getRoleRow(roleId: number) {
  const [role] = await db.select().from(roles).where(eq(roles.id, roleId));
  if (!role) throw new AppError("Choose a role.");
  return role;
}

async function checkBranchList(roleId: number, list: number[]) {
  if (list.length) {
    const found = await db.select({ id: branches.id }).from(branches).where(inArray(branches.id, list));
    if (found.length !== new Set(list).size) throw new AppError("One of the selected branches no longer exists.");
  }
  if (!list.length && (await roleNeedsBranches(roleId))) {
    throw new AppError("This role has Branch-wise permissions: pick the user's branch(es).");
  }
}

async function saveBranches(userId: number, list: number[]) {
  await db.delete(userBranches).where(eq(userBranches.userId, userId));
  const unique = [...new Set(list)];
  if (unique.length) await db.insert(userBranches).values(unique.map((branchId) => ({ userId, branchId })));
}

/** Other active Super Admin users (the system must always keep one). */
async function otherActiveSuperAdmins(userId: number) {
  const [row] = await db
    .select({ n: count() })
    .from(users)
    .innerJoin(roles, eq(roles.id, users.roleId))
    .where(and(eq(roles.isSuperAdmin, true), eq(users.isActive, true), ne(users.id, userId)));
  return Number(row?.n ?? 0);
}

export async function createUser(input: z.infer<typeof UserCreateSchema>) {
  const role = await getRoleRow(input.roleId);
  if (!role.isActive) throw new AppError(`The role "${role.name}" is disabled. Enable it first or choose another role.`);
  const list = input.branchIds ?? [];
  await checkBranchList(role.id, list);
  const passwordHash = await bcrypt.hash(input.password, 10);
  const [res] = await db.insert(users).values({ name: input.name, email: input.email, passwordHash, roleId: role.id });
  await saveBranches(res.insertId, list);
  const row = await getUser(res.insertId);
  noteActivity({ summary: `Created user ${row.name} (${row.email}) · role ${row.roleName}`, entity: { type: "user", id: row.id, ref: row.email } });
  return row;
}

const branchNames = (u: { branches: { name: string }[] }) => u.branches.map((b) => b.name).join(", ") || null;
const USER_FIELDS = { name: "Name", email: "Email", roleName: "Role", isActive: "Active", branchList: "Branches" };

export async function updateUser(userId: number, input: z.infer<typeof UserUpdateSchema>, actor: CurrentUser) {
  const current = await getUser(userId);
  const roleId = input.roleId ?? current.roleId;
  const role = await getRoleRow(roleId);

  if (userId === actor.id) {
    if (input.isActive === false) throw new AppError("You can't disable your own account.");
    if (roleId !== current.roleId) throw new AppError("You can't change your own role.");
  }
  if (roleId !== current.roleId && !role.isActive) throw new AppError(`The role "${role.name}" is disabled. Enable it first or choose another role.`);
  const losesSuperAdmin = current.isSuperAdmin && current.isActive && (input.isActive === false || !role.isSuperAdmin);
  if (losesSuperAdmin && (await otherActiveSuperAdmins(userId)) === 0) {
    throw new AppError("This is the only active Super Admin. Give another user the Super Admin role first.");
  }

  const list = input.branchIds ?? current.branches.map((b) => b.id);
  await checkBranchList(roleId, list);

  const rest: Partial<typeof users.$inferInsert> = {};
  if (input.name !== undefined) rest.name = input.name;
  if (input.email !== undefined) rest.email = input.email;
  if (input.roleId !== undefined) rest.roleId = input.roleId;
  if (input.isActive !== undefined) rest.isActive = input.isActive;
  if (Object.keys(rest).length) await db.update(users).set(rest).where(eq(users.id, userId));
  if (input.branchIds) await saveBranches(userId, list);
  const row = await getUser(userId);
  noteActivity({
    summary: `Edited user ${row.name} (${row.email})`,
    entity: { type: "user", id: row.id, ref: row.email },
    changes: diff({ ...current, branchList: branchNames(current) }, { ...row, branchList: branchNames(row) }, USER_FIELDS),
  });
  return row;
}

/** New password set by the administrator; also unlocks the account. */
export async function resetPassword(userId: number, input: z.infer<typeof PasswordResetSchema>) {
  await getUser(userId);
  const passwordHash = await bcrypt.hash(input.password, 10);
  await db.update(users).set({ passwordHash, failedLogins: 0, lockedUntil: null }).where(eq(users.id, userId));
  const row = await getUser(userId);
  noteActivity({ summary: `Reset the password of ${row.name} (${row.email})`, entity: { type: "user", id: row.id, ref: row.email } });
  return row;
}

/** Clears a lock from wrong passwords. */
export async function unlockUser(userId: number) {
  await getUser(userId);
  await db.update(users).set({ failedLogins: 0, lockedUntil: null }).where(eq(users.id, userId));
  const row = await getUser(userId);
  noteActivity({ summary: `Unlocked the account of ${row.name} (${row.email})`, entity: { type: "user", id: row.id, ref: row.email } });
  return row;
}
