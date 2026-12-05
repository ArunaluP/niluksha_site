"use server";

import { revalidatePath } from "next/cache";
import * as z from "zod";
import {
  createRole,
  deleteRole,
  duplicateRole,
  RoleActiveSchema,
  RoleSaveSchema,
  RoleUpdateSchema,
  setRoleActive,
  updateRole,
} from "@/features/roles/service";
import {
  createUser,
  PasswordResetSchema,
  resetPassword,
  unlockUser,
  updateUser,
  UserCreateSchema,
  UserUpdateSchema,
} from "@/features/users/service";
import { protectedAction } from "@/lib/action";
import { id } from "@/lib/validation";

/** Users and roles change what every page shows: refresh them all. */
const refresh = () => revalidatePath("/", "layout");

// users
export const createUserAction = protectedAction({ permission: "users.manage", schema: UserCreateSchema }, async (input) => {
  const r = await createUser(input);
  refresh();
  return { id: r.id };
});
export const updateUserAction = protectedAction({ permission: "users.manage", schema: UserUpdateSchema.extend({ id }) }, async ({ id, ...input }, user) => {
  await updateUser(id, input, user);
  refresh();
  return null;
});
export const resetPasswordAction = protectedAction({ permission: "users.manage", schema: PasswordResetSchema.extend({ id }) }, async ({ id, ...input }) => {
  await resetPassword(id, input);
  refresh();
  return null;
});
export const unlockUserAction = protectedAction({ permission: "users.manage", schema: z.object({ id }) }, async ({ id }) => {
  await unlockUser(id);
  refresh();
  return null;
});

// roles
export const createRoleAction = protectedAction({ permission: "roles.manage", schema: RoleSaveSchema }, async (input, user) => {
  const r = await createRole(input, user);
  refresh();
  return { id: r.id };
});
export const updateRoleAction = protectedAction({ permission: "roles.manage", schema: RoleUpdateSchema.extend({ id }) }, async ({ id, ...input }) => {
  await updateRole(id, input);
  refresh();
  return null;
});
export const duplicateRoleAction = protectedAction({ permission: "roles.manage", schema: z.object({ id }) }, async ({ id }, user) => {
  const r = await duplicateRole(id, user);
  refresh();
  return { id: r.id, name: r.name };
});
export const setRoleActiveAction = protectedAction({ permission: "roles.manage", schema: RoleActiveSchema.extend({ id }) }, async ({ id, isActive }) => {
  await setRoleActive(id, isActive);
  refresh();
  return null;
});
export const deleteRoleAction = protectedAction({ permission: "roles.manage", schema: z.object({ id }) }, async ({ id }) => {
  await deleteRole(id);
  refresh();
  return null;
});
