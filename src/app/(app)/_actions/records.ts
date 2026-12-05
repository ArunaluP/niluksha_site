"use server";

/** Server actions for master data screens — thin wrappers over the same services as the REST API. */
import { revalidatePath } from "next/cache";
import * as z from "zod";
import { BranchCreateSchema, BranchUpdateSchema, createBranch, updateBranch } from "@/features/branches/service";
import {
  ALT_PHONE_ISSUE,
  altPhoneDiffers,
  CustomerUpdateFields,
  PatientUpdateSchema,
  updateCustomer,
  updatePatient,
} from "@/features/customers/service";
import {
  addLeave,
  createEmployee,
  deleteLeave,
  EmployeeCreateSchema,
  EmployeeUpdateSchema,
  LeaveCreateSchema,
  updateEmployee,
} from "@/features/employees/service";
import { createHospital, HospitalCreateSchema, HospitalUpdateSchema, updateHospital } from "@/features/hospitals/service";
import { createPackage, PackageCreateSchema, PackageUpdateSchema, updatePackage } from "@/features/packages/service";
import { addDocument, DocumentUploadSchema, removeDocument } from "@/features/employees/documents";
import { LogoSchema, RemoveLogoSchema, removeLogo, saveLogo, SettingsUpdateSchema, updateSettings } from "@/features/settings/service";
import { protectedAction } from "@/lib/action";
import { id } from "@/lib/validation";

const refresh = () => revalidatePath("/", "layout");

// branches
export const createBranchAction = protectedAction({ permission: "branches.create", schema: BranchCreateSchema }, async (input) => {
  const r = await createBranch(input);
  refresh();
  return { id: r.id };
});
export const updateBranchAction = protectedAction(
  { permission: "branches.edit", schema: BranchUpdateSchema.extend({ id }) },
  async ({ id, ...input }) => {
    await updateBranch(id, input);
    refresh();
    return null;
  },
);

// hospitals
export const createHospitalAction = protectedAction({ permission: "hospitals.create", schema: HospitalCreateSchema }, async (input) => {
  const r = await createHospital(input);
  refresh();
  return { id: r.id };
});
export const updateHospitalAction = protectedAction(
  {
    permission: "hospitals.edit",
    schema: HospitalUpdateSchema.extend({ id }),
  },
  async ({ id, ...input }) => {
    await updateHospital(id, input);
    refresh();
    return null;
  },
);

// employees + leave
export const createEmployeeAction = protectedAction(
  { permission: "employees.register", schema: EmployeeCreateSchema },
  async (input, user) => {
    const r = await createEmployee(input, user);
    refresh();
    return { id: r.id };
  },
);
export const updateEmployeeAction = protectedAction(
  {
    permission: "employees.edit",
    schema: EmployeeUpdateSchema.extend({ id }),
  },
  async ({ id, ...input }, user) => {
    await updateEmployee(id, input, user);
    refresh();
    return null;
  },
);
export const addLeaveAction = protectedAction(
  {
    permission: "employees.leave",
    schema: z.object({ employeeId: id }).and(LeaveCreateSchema),
  },
  async ({ employeeId, ...input }, user) => {
    await addLeave(employeeId, input, user);
    refresh();
    return null;
  },
);
export const deleteLeaveAction = protectedAction({ permission: "employees.leave", schema: z.object({ id }) }, async ({ id }, user) => {
  await deleteLeave(id, user);
  refresh();
  return null;
});

// customers + patients
export const updateCustomerAction = protectedAction(
  {
    permission: "customers.manage",
    schema: CustomerUpdateFields.extend({ id }).refine(altPhoneDiffers, ALT_PHONE_ISSUE),
  },
  async ({ id, ...input }) => {
    await updateCustomer(id, input);
    refresh();
    return null;
  },
);
export const updatePatientAction = protectedAction(
  { permission: "customers.manage", schema: PatientUpdateSchema.extend({ id }) },
  async ({ id, ...input }) => {
    await updatePatient(id, input);
    refresh();
    return null;
  },
);

// users + roles: see access.ts

// settings
export const updateSettingsAction = protectedAction({ permission: "settings.manage", schema: SettingsUpdateSchema }, async (input, user) => {
  await updateSettings(input, user);
  refresh();
  return null;
});

// packages (Director)
export const createPackageAction = protectedAction({ permission: "packages.manage", schema: PackageCreateSchema }, async (input) => {
  const r = await createPackage(input);
  refresh();
  return { id: r.id };
});
export const updatePackageAction = protectedAction(
  { permission: "packages.manage", schema: PackageUpdateSchema.extend({ id }) },
  async ({ id, ...input }) => {
    await updatePackage(id, input);
    refresh();
    return null;
  },
);

export const saveLogoAction = protectedAction({ permission: "settings.manage", schema: LogoSchema }, async ({ logo, kind }, user) => {
  const r = await saveLogo(logo, user, kind);
  revalidatePath("/", "layout"); // sidebar, login page and browser tab icon
  return r;
});

export const removeLogoAction = protectedAction({ permission: "settings.manage", schema: RemoveLogoSchema }, async ({ kind }) => {
  const r = await removeLogo(kind);
  revalidatePath("/", "layout");
  return r;
});

// employee document images (uploaded one at a time after the form is saved)
export const addEmployeeDocumentAction = protectedAction(
  { permission: ["employees.register", "employees.edit"], schema: DocumentUploadSchema.extend({ employeeId: id }) },
  async ({ employeeId, ...input }, user) => addDocument(employeeId, input, user),
);

export const removeEmployeeDocumentAction = protectedAction({ permission: ["employees.register", "employees.edit"], schema: z.object({ id }) }, async ({ id }, user) =>
  removeDocument(id, user),
);
