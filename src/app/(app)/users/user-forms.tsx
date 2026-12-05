"use client";

import { KeyRound, Pencil, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { BranchPicker } from "@/components/app/branch-picker";
import { Button, Field, Input, Select } from "@/components/ui";
import { Dialog } from "@/components/ui/client";
import { createUserAction, resetPasswordAction, updateUserAction } from "../_actions/access";

export type RoleOption = { id: number; name: string; isActive: boolean; isSuperAdmin: boolean; needsBranches: boolean };
type Branch = { id: number; name: string; isActive: boolean };
type Errors = Record<string, string[] | undefined>;

/** Add / edit a user: name, email, (password), role, and the branches when the role is Branch-wise. */
export function UserFormButton({
  mode,
  roles,
  branches,
  user,
  isSelf,
}: {
  mode: "create" | "edit";
  roles: RoleOption[];
  branches: Branch[];
  user?: { id: number; name: string; email: string; roleId: number; branchIds: number[]; isActive: boolean };
  isSelf?: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const [errors, setErrors] = useState<Errors>({});
  const blank = () => ({
    name: user?.name ?? "",
    email: user?.email ?? "",
    password: "",
    roleId: user?.roleId ? String(user.roleId) : "",
    branchIds: user?.branchIds ?? [],
    isActive: user?.isActive ?? true,
  });
  const [v, setV] = useState(blank);
  const role = roles.find((r) => String(r.id) === v.roleId);
  // A disabled role can stay on a user who has it, but can't be given to anyone new.
  const choices = roles.filter((r) => r.isActive || r.id === user?.roleId);

  function save() {
    const payload =
      mode === "create"
        ? { name: v.name, email: v.email, password: v.password, roleId: Number(v.roleId) || undefined, branchIds: v.branchIds }
        : { id: user!.id, name: v.name, email: v.email, roleId: Number(v.roleId), branchIds: v.branchIds, isActive: v.isActive };
    start(async () => {
      const r = mode === "create" ? await createUserAction(payload as never) : await updateUserAction(payload as never);
      if (!r.ok) {
        setErrors(r.fieldErrors ?? {});
        toast.error(r.error);
        return;
      }
      toast.success(mode === "create" ? "User created" : "User updated");
      setOpen(false);
      router.refresh();
    });
  }

  return (
    <>
      <Button
        variant={mode === "create" ? "primary" : "ghost"}
        size={mode === "create" ? "md" : "sm"}
        onClick={() => {
          setV(blank());
          setErrors({});
          setOpen(true);
        }}
      >
        {mode === "create" ? <Plus size={15} /> : <Pencil size={14} />} {mode === "create" ? "Add user" : "Edit"}
      </Button>
      <Dialog open={open} onClose={() => setOpen(false)} title={mode === "create" ? "Add user" : `Edit ${user?.name}`} subtitle="Login, role and branches">
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
          className="grid gap-4 sm:grid-cols-2"
        >
          <Field label="Full name" required error={errors.name} className="sm:col-span-2">
            <Input value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} />
          </Field>
          <Field label="Email (login)" required error={errors.email} className="sm:col-span-2">
            <Input type="email" value={v.email} onChange={(e) => setV({ ...v, email: e.target.value })} />
          </Field>
          {mode === "create" && (
            <Field label="Password" required error={errors.password} hint="At least 8 characters" className="sm:col-span-2">
              <Input type="password" autoComplete="new-password" value={v.password} onChange={(e) => setV({ ...v, password: e.target.value })} />
            </Field>
          )}
          <Field label="Role" required error={errors.roleId} hint={isSelf ? "You can't change your own role." : undefined} className="sm:col-span-2">
            <Select value={v.roleId} disabled={isSelf} onChange={(e) => setV({ ...v, roleId: e.target.value })}>
              {!v.roleId && <option value="">Select…</option>}
              {choices.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                  {r.isSuperAdmin ? " — every permission" : ""}
                  {!r.isActive ? " (disabled)" : ""}
                </option>
              ))}
            </Select>
          </Field>
          {(role?.needsBranches || v.branchIds.length > 0) && (
            <Field
              label={role?.needsBranches ? "Branches" : "Branches (not used by this role)"}
              required={role?.needsBranches}
              error={errors.branchIds}
              hint={role?.needsBranches ? "The role's Branch-wise permissions apply to these branches." : "This role has no Branch-wise permissions."}
              className="sm:col-span-2"
            >
              <BranchPicker branches={branches} value={v.branchIds} onChange={(ids) => setV({ ...v, branchIds: ids })} />
            </Field>
          )}
          {mode === "edit" && (
            <label className="flex items-center gap-2.5 text-sm sm:col-span-2">
              <input
                type="checkbox"
                checked={v.isActive}
                disabled={isSelf}
                onChange={(e) => setV({ ...v, isActive: e.target.checked })}
                className="h-4 w-4 accent-[#6658f5]"
              />
              Can log in (uncheck to disable the account — nothing is deleted)
            </label>
          )}
          <div className="flex justify-end gap-2 pt-1 sm:col-span-2">
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : mode === "create" ? "Create user" : "Save"}
            </Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}

/** Super Admin sets a new password (also unlocks the account). */
export function ResetPasswordButton({ id, name }: { id: number; name: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [err, setErr] = useState<string | undefined>();
  const [pending, start] = useTransition();

  function save() {
    if (pw.length < 8) return setErr("Password must be at least 8 characters.");
    if (pw !== pw2) return setErr("The two passwords are not the same.");
    start(async () => {
      const r = await resetPasswordAction({ id, password: pw });
      if (!r.ok) {
        setErr(r.fieldErrors?.password?.[0] ?? r.error);
        return;
      }
      toast.success(`New password set for ${name}`);
      setOpen(false);
      router.refresh();
    });
  }

  return (
    <>
      <Button
        variant="ghost"
        size="sm"
        onClick={() => {
          setPw("");
          setPw2("");
          setErr(undefined);
          setOpen(true);
        }}
      >
        <KeyRound size={14} /> Password
      </Button>
      <Dialog open={open} onClose={() => setOpen(false)} title="Reset password" subtitle={`${name} logs in with this new password (it also unlocks the account).`}>
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
          className="space-y-4"
        >
          <Field label="New password" required hint="At least 8 characters">
            <Input type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} />
          </Field>
          <Field label="Type it again" required error={err ? [err] : undefined}>
            <Input type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} />
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Set password"}
            </Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}
