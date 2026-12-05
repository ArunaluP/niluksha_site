"use client";

import { Save } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { BranchPicker } from "@/components/app/branch-picker";
import { Button, Card, cn, Field, Input } from "@/components/ui";
import { PERMISSION_GROUPS, SCOPE_LABELS, SCOPES, type Permission, type RoleGrant, type ScopeKind } from "@/lib/permission-catalog";
import { createRoleAction, updateRoleAction } from "../_actions/access";

type Branch = { id: number; name: string; isActive: boolean };
type State = Partial<Record<Permission, { scope: ScopeKind | null; branchIds: number[] }>>;

/**
 * Create / edit a role: tick permissions; each branch-aware permission also gets a scope —
 * Branch-wise (the user's branches), All branches, or Selected branches (picked here).
 */
export function RoleEditor({
  roleId,
  initialName,
  initialGrants,
  branches,
  readOnly,
}: {
  roleId?: number;
  initialName: string;
  initialGrants: RoleGrant[];
  branches: Branch[];
  readOnly?: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [name, setName] = useState(initialName);
  const [errors, setErrors] = useState<Record<string, string[] | undefined>>({});
  const [grants, setGrants] = useState<State>(() =>
    Object.fromEntries(initialGrants.map((g) => [g.permission, { scope: g.scope ?? null, branchIds: g.branchIds ?? [] }])),
  );
  const count = Object.keys(grants).length;

  const toggle = (p: Permission, scoped: boolean) =>
    setGrants((g) => {
      const next = { ...g };
      if (next[p]) delete next[p];
      else next[p] = { scope: scoped ? "own" : null, branchIds: [] };
      return next;
    });
  const setScope = (p: Permission, scope: ScopeKind) => setGrants((g) => ({ ...g, [p]: { ...g[p]!, scope } }));
  const setBranches = (p: Permission, branchIds: number[]) => setGrants((g) => ({ ...g, [p]: { ...g[p]!, branchIds } }));
  const toggleGroup = (keys: { key: Permission; scoped: boolean }[], on: boolean) =>
    setGrants((g) => {
      const next = { ...g };
      for (const k of keys) {
        if (on && !next[k.key]) next[k.key] = { scope: k.scoped ? "own" : null, branchIds: [] };
        if (!on) delete next[k.key];
      }
      return next;
    });
  /** Same scope for every ticked branch-aware permission (quick setup). */
  const scopeAll = (scope: ScopeKind) =>
    setGrants((g) => Object.fromEntries(Object.entries(g).map(([k, v]) => [k, v!.scope ? { ...v!, scope } : v])) as State);

  function save() {
    const missing = Object.entries(grants).find(([, v]) => v!.scope === "selected" && !v!.branchIds.length);
    if (missing) return void toast.error("Pick at least one branch for each permission set to \"Selected branches\".");
    const list = Object.entries(grants).map(([permission, v]) => ({
      permission: permission as Permission,
      scope: v!.scope,
      branchIds: v!.scope === "selected" ? v!.branchIds : [],
    }));
    start(async () => {
      const r = roleId ? await updateRoleAction({ id: roleId, name, grants: list }) : await createRoleAction({ name, grants: list });
      if (!r.ok) {
        setErrors(r.fieldErrors ?? {});
        toast.error(r.error);
        return;
      }
      toast.success(roleId ? "Role saved" : "Role created");
      if (!roleId && r.data && "id" in r.data) router.push(`/roles/${(r.data as { id: number }).id}`);
      else router.refresh();
    });
  }

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
      className="space-y-5"
    >
      <Card strong className="flex flex-wrap items-end gap-4 p-5">
        <Field label="Role name" required error={errors.name} className="min-w-[240px] flex-1">
          <Input value={name} disabled={readOnly} maxLength={80} onChange={(e) => setName(e.target.value)} placeholder="e.g. Branch HR" />
        </Field>
        {!readOnly && (
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
            Set every branch-aware permission to:
            {SCOPES.map((s) => (
              <button key={s} type="button" onClick={() => scopeAll(s)} className="rounded-lg bg-white/70 px-2.5 py-1 font-medium text-ink/80 hover:bg-white">
                {SCOPE_LABELS[s].replace(" (user's branches)", "")}
              </button>
            ))}
          </div>
        )}
      </Card>

      {readOnly && (
        <div className="rounded-2xl bg-accent-soft/80 px-4 py-3 text-sm text-accent">
          Super Admin has every permission on every branch, including future ones. It can&apos;t be edited, disabled or deleted. Use <b>Duplicate</b> to start a
          custom role from it.
        </div>
      )}

      <div className="grid gap-5 xl:grid-cols-2">
        {PERMISSION_GROUPS.map((g) => {
          const keys = g.items.map((i) => ({ key: i.key as Permission, scoped: "scoped" in i && !!i.scoped }));
          const allOn = keys.every((k) => readOnly || grants[k.key]);
          return (
            <Card key={g.title} className="p-5">
              <div className="mb-3 flex items-center justify-between">
                <div className="text-[15px] font-semibold">{g.title}</div>
                {!readOnly && (
                  <button type="button" onClick={() => toggleGroup(keys, !allOn)} className="text-xs font-medium text-accent hover:underline">
                    {allOn ? "Clear all" : "Select all"}
                  </button>
                )}
              </div>
              <div className="space-y-2.5">
                {g.items.map((item) => {
                  const key = item.key as Permission;
                  const scoped = "scoped" in item && !!item.scoped;
                  const on = readOnly || !!grants[key];
                  const v = grants[key];
                  return (
                    <div key={key} className={cn("rounded-xl px-3 py-2.5 transition", on ? "bg-white/70" : "bg-white/30")}>
                      <label className="flex cursor-pointer items-start gap-2.5">
                        <input type="checkbox" checked={on} disabled={readOnly} onChange={() => toggle(key, scoped)} className="mt-0.5 h-4 w-4 accent-[#6658f5]" />
                        <span className="min-w-0 flex-1">
                          <span className="text-sm font-medium">{item.label}</span>
                          {"hint" in item && item.hint && <span className="block text-xs text-muted">{item.hint}</span>}
                        </span>
                        {scoped && !on && <span className="shrink-0 text-[11px] text-muted">branch-aware</span>}
                      </label>
                      {scoped && on && !readOnly && v && (
                        <div className="mt-2.5 space-y-2 pl-6.5">
                          <div className="flex flex-wrap gap-1 rounded-xl border border-white/80 bg-white/50 p-0.5 text-[12px]">
                            {SCOPES.map((s) => (
                              <button
                                key={s}
                                type="button"
                                onClick={() => setScope(key, s)}
                                className={cn("rounded-lg px-2.5 py-1 font-medium transition", v.scope === s ? "bg-accent-soft text-accent" : "text-muted hover:text-ink")}
                              >
                                {SCOPE_LABELS[s]}
                              </button>
                            ))}
                          </div>
                          {v.scope === "selected" && <BranchPicker branches={branches} value={v.branchIds} onChange={(ids) => setBranches(key, ids)} />}
                        </div>
                      )}
                      {scoped && on && readOnly && <div className="mt-1 pl-6.5 text-xs text-muted">All branches</div>}
                    </div>
                  );
                })}
              </div>
            </Card>
          );
        })}
      </div>

      {!readOnly && (
        <div className="glass-strong sticky bottom-4 z-10 flex items-center justify-between gap-3 px-5 py-3">
          <span className="text-sm text-muted">
            {count} permission{count === 1 ? "" : "s"} ticked
          </span>
          <Button type="submit" disabled={pending}>
            <Save size={15} /> {pending ? "Saving…" : roleId ? "Save role" : "Create role"}
          </Button>
        </div>
      )}
    </form>
  );
}
