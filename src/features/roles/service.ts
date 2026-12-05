import "server-only";
import { and, asc, count, eq, inArray, sql } from "drizzle-orm";
import * as z from "zod";
import { diff, noteActivity } from "@/lib/activity";
import { db } from "@/db";
import { branches, rolePermissionBranches, rolePermissions, roles, users } from "@/db/schema";
import type { CurrentUser } from "@/lib/dal";
import { AppError, ConflictError, NotFoundError } from "@/lib/errors";
import {
  ALL_PERMISSIONS,
  isScoped,
  PERMISSION_GROUPS,
  PERMISSION_LABELS,
  SCOPE_LABELS,
  SCOPES,
  type Permission,
  type RoleGrant,
  type ScopeKind,
} from "@/lib/permission-catalog";
import { id, reqText } from "@/lib/validation";
import { loadRoleGrants } from "./grants";

/* ------------------------------------------------------------------ schemas */

const grant = z.object({
  permission: z.enum(ALL_PERMISSIONS as [Permission, ...Permission[]]),
  scope: z.enum(SCOPES).nullable().optional(),
  branchIds: z.array(id).max(200).optional(),
});

/** Grants are checked together: scope only on branch-aware permissions, branches only for 'selected'. */
const grants = z
  .array(grant)
  .max(ALL_PERMISSIONS.length)
  .superRefine((list, ctx) => {
    const seen = new Set<string>();
    list.forEach((g, i) => {
      if (seen.has(g.permission)) ctx.addIssue({ code: "custom", path: [i], message: "A permission is listed twice." });
      seen.add(g.permission);
      if (isScoped(g.permission) && !g.scope)
        ctx.addIssue({ code: "custom", path: [i, "scope"], message: "Choose the branches for this permission." });
      if (g.scope === "selected" && !g.branchIds?.length)
        ctx.addIssue({ code: "custom", path: [i, "branchIds"], message: "Pick at least one branch." });
    });
  })
  .transform((list) =>
    list.map(
      (g): RoleGrant => ({
        permission: g.permission,
        scope: isScoped(g.permission) ? g.scope : null,
        branchIds: isScoped(g.permission) && g.scope === "selected" ? [...new Set(g.branchIds)] : [],
      }),
    ),
  );

export const RoleSaveSchema = z.object({
  name: reqText(80, "Role name"),
  grants,
});
export const RoleUpdateSchema = RoleSaveSchema.partial();
export const RoleActiveSchema = z.object({ isActive: z.boolean() });

/* ------------------------------------------------------------------ reads */

/** All roles with how many users each has (active / all) and their permissions. */
export async function listRoles() {
  const [rows, counts, perms] = await Promise.all([
    db.select().from(roles).orderBy(sql`${roles.isSuperAdmin} DESC`, asc(roles.name)),
    db
      .select({ roleId: users.roleId, total: count(), active: sql<number>`SUM(${users.isActive})` })
      .from(users)
      .groupBy(users.roleId),
    db.select({ roleId: rolePermissions.roleId, permission: rolePermissions.permission, scope: rolePermissions.scope }).from(rolePermissions),
  ]);
  return rows.map((r) => {
    const c = counts.find((x) => x.roleId === r.id);
    return {
      ...r,
      userCount: Number(c?.total ?? 0),
      activeUserCount: Number(c?.active ?? 0),
      grants: perms.filter((p) => p.roleId === r.id).map(({ permission, scope }) => ({ permission, scope })),
    };
  });
}

export async function getRole(roleId: number) {
  const [role] = await db.select().from(roles).where(eq(roles.id, roleId));
  if (!role) throw new NotFoundError("Role");
  const [grantList, members] = await Promise.all([loadRoleGrants(roleId), usersOfRole(roleId)]);
  return { ...role, grants: grantList, users: members };
}

/** "Users in this role". */
export async function usersOfRole(roleId: number) {
  return db
    .select({ id: users.id, name: users.name, email: users.email, isActive: users.isActive, lastLoginAt: users.lastLoginAt })
    .from(users)
    .where(eq(users.roleId, roleId))
    .orderBy(asc(users.name));
}

/** Roles for the user form: active ones, plus whether they need the user's branches. */
export async function roleOptions() {
  const [rows, own] = await Promise.all([
    db.select({ id: roles.id, name: roles.name, isActive: roles.isActive, isSuperAdmin: roles.isSuperAdmin }).from(roles).orderBy(sql`${roles.isSuperAdmin} DESC`, asc(roles.name)),
    db.selectDistinct({ roleId: rolePermissions.roleId }).from(rolePermissions).where(eq(rolePermissions.scope, "own")),
  ]);
  const needs = new Set(own.map((o) => o.roleId));
  return rows.map((r) => ({ ...r, needsBranches: needs.has(r.id) }));
}

export async function roleNeedsBranches(roleId: number) {
  const [row] = await db
    .select({ n: count() })
    .from(rolePermissions)
    .where(and(eq(rolePermissions.roleId, roleId), eq(rolePermissions.scope, "own")));
  return Number(row?.n ?? 0) > 0;
}

/* ------------------------------------------------------------------ writes */

async function lockRole(tx: Tx, roleId: number) {
  const [role] = await tx.select().from(roles).where(eq(roles.id, roleId)).for("update");
  if (!role) throw new NotFoundError("Role");
  return role;
}
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

async function checkBranches(tx: Tx, list: RoleGrant[]) {
  const ids = [...new Set(list.flatMap((g) => g.branchIds ?? []))];
  if (!ids.length) return;
  const found = await tx.select({ id: branches.id }).from(branches).where(inArray(branches.id, ids));
  if (found.length !== ids.length) throw new AppError("One of the selected branches no longer exists.");
}

async function writeGrants(tx: Tx, roleId: number, list: RoleGrant[]) {
  await tx.delete(rolePermissions).where(eq(rolePermissions.roleId, roleId)); // cascades to the branches
  if (!list.length) return;
  await tx.insert(rolePermissions).values(list.map((g) => ({ roleId, permission: g.permission, scope: g.scope ?? null })));
  const picked = list.flatMap((g) => (g.branchIds ?? []).map((branchId) => ({ roleId, permission: g.permission, branchId })));
  if (picked.length) await tx.insert(rolePermissionBranches).values(picked);
}

export async function createRole(input: z.infer<typeof RoleSaveSchema>, actor: CurrentUser) {
  const roleId = await db.transaction(async (tx) => {
    await checkBranches(tx, input.grants);
    const [res] = await tx.insert(roles).values({ name: input.name, createdBy: actor.id });
    await writeGrants(tx, res.insertId, input.grants);
    return res.insertId;
  });
  const row = await getRole(roleId);
  noteActivity({
    summary: `Created role ${row.name} with ${row.grants.length} permission${row.grants.length === 1 ? "" : "s"}`,
    entity: { type: "role", id: row.id, ref: row.name },
  });
  return row;
}

/** "Bookings: Assign caregivers (all branches)" — for the Activity log. */
const grantText = (g: { permission: string; scope: string | null; branchIds: number[] }) =>
  `${PERMISSION_LABELS[g.permission as Permission] ?? g.permission}${g.scope ? ` (${SCOPE_LABELS[g.scope as ScopeKind] ?? g.scope}${g.branchIds.length ? `: ${g.branchIds.length}` : ""})` : ""}`;

function grantChanges(before: Awaited<ReturnType<typeof getRole>>, after: Awaited<ReturnType<typeof getRole>>) {
  const a = new Set(before.grants.map(grantText));
  const b = new Set(after.grants.map(grantText));
  const added = [...b].filter((x) => !a.has(x));
  const removed = [...a].filter((x) => !b.has(x));
  return [
    ...diff(before, after, { name: "Name" }),
    ...(added.length ? [{ field: "grantsAdded", label: "Permissions added", from: null, to: added.join("; ").slice(0, 200) }] : []),
    ...(removed.length ? [{ field: "grantsRemoved", label: "Permissions removed", from: removed.join("; ").slice(0, 200), to: null }] : []),
  ];
}

export async function updateRole(roleId: number, input: z.infer<typeof RoleUpdateSchema>) {
  const before = await getRole(roleId);
  await db.transaction(async (tx) => {
    const role = await lockRole(tx, roleId);
    if (role.isSuperAdmin) throw new AppError("The Super Admin role always has every permission and can't be changed.");
    if (input.name !== undefined) await tx.update(roles).set({ name: input.name }).where(eq(roles.id, roleId));
    if (input.grants) {
      await checkBranches(tx, input.grants);
      await writeGrants(tx, roleId, input.grants);
    }
  });
  const row = await getRole(roleId);
  noteActivity({ summary: `Edited role ${row.name}`, entity: { type: "role", id: row.id, ref: row.name }, changes: grantChanges(before, row) });
  return row;
}

/** Copy a role (permissions + branches) as "<name> (copy)", "<name> (copy 2)", … — disabled roles copy too. */
export async function duplicateRole(roleId: number, actor: CurrentUser) {
  const source = await getRole(roleId);
  const names = new Set((await db.select({ name: roles.name }).from(roles)).map((r) => r.name.toLowerCase()));
  const base = `${source.name} (copy`.slice(0, 70);
  let name = `${base})`;
  for (let n = 2; names.has(name.toLowerCase()); n++) name = `${base} ${n})`;
  // Super Admin's copy is an ordinary role with every permission on all branches.
  const list: RoleGrant[] = source.isSuperAdmin
    ? PERMISSION_GROUPS.flatMap((g) => g.items.map((i) => ({ permission: i.key, scope: isScoped(i.key) ? ("all" as const) : null, branchIds: [] })))
    : source.grants.map((g) => ({ permission: g.permission as Permission, scope: g.scope, branchIds: g.branchIds }));
  return createRole({ name, grants: list.filter((g) => (ALL_PERMISSIONS as string[]).includes(g.permission)) }, actor);
}

/** Disable → every user of the role is signed out at their next click and can't log in; nothing is deleted. */
export async function setRoleActive(roleId: number, isActive: boolean) {
  await db.transaction(async (tx) => {
    const role = await lockRole(tx, roleId);
    if (role.isSuperAdmin && !isActive) throw new AppError("The Super Admin role can't be disabled.");
    await tx.update(roles).set({ isActive }).where(eq(roles.id, roleId));
  });
  const row = await getRole(roleId);
  noteActivity({ summary: `${isActive ? "Enabled" : "Disabled"} role ${row.name}`, entity: { type: "role", id: row.id, ref: row.name } });
  return row;
}

/** Only a role nobody has ever been given can be deleted; otherwise disable it. */
export async function deleteRole(roleId: number) {
  await db.transaction(async (tx) => {
    const role = await lockRole(tx, roleId);
    if (role.isSuperAdmin) throw new AppError("The Super Admin role can't be deleted.");
    const [c] = await tx.select({ n: count() }).from(users).where(eq(users.roleId, roleId));
    if (Number(c?.n ?? 0) > 0) throw new ConflictError("This role still has users. Move them to another role first, or disable the role instead.");
    await tx.delete(roles).where(eq(roles.id, roleId));
    noteActivity({ summary: `Deleted role ${role.name}`, entity: { type: "role", id: role.id, ref: role.name } });
  });
  return { deleted: true };
}
