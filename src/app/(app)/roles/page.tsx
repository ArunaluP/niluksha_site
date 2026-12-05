import { Pencil, Plus, ShieldCheck, Users } from "lucide-react";
import Link from "next/link";
import { Card, LinkButton, PageHeader, Pill } from "@/components/ui";
import { ActionButton } from "@/components/ui/client";
import { listRoles } from "@/features/roles/service";
import { requirePermission } from "@/lib/dal";
import { isPermission, PERMISSION_GROUPS } from "@/lib/permission-catalog";
import { deleteRoleAction, setRoleActiveAction } from "../_actions/access";
import { DuplicateRoleButton } from "./role-buttons";

export const metadata = { title: "Roles · CareLink" };

const SCOPE_SHORT = { own: "user's branches", all: "all branches", selected: "selected branches" } as const;

/** "Bookings 6 · Invoices 3 · Employees 2 (user's branches)" — one line per role. */
function summary(grants: { permission: string; scope: "own" | "all" | "selected" | null }[]) {
  return PERMISSION_GROUPS.map((g) => {
    const mine = grants.filter((x) => isPermission(x.permission) && g.items.some((i) => i.key === x.permission));
    if (!mine.length) return null;
    const scopes = [...new Set(mine.map((m) => m.scope).filter((s): s is "own" | "all" | "selected" => !!s))];
    const scope = scopes.length === 1 && scopes[0] !== "all" ? ` (${SCOPE_SHORT[scopes[0]]})` : scopes.length > 1 ? " (mixed branches)" : "";
    return `${g.title} ${mine.length}/${g.items.length}${scope}`;
  }).filter(Boolean);
}

export default async function RolesPage() {
  await requirePermission("roles.manage");
  const roles = await listRoles();

  return (
    <div>
      <PageHeader
        title="Roles"
        subtitle="A role is a set of permissions. Give each user one role on the Users page."
        actions={
          <LinkButton href="/roles/new">
            <Plus size={15} /> New role
          </LinkButton>
        }
      />
      <div className="grid gap-5 lg:grid-cols-2">
        {roles.map((r) => {
          const lines = summary(r.grants);
          return (
            <Card key={r.id} className={r.isActive ? "p-5" : "p-5 opacity-75"}>
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span
                    className={`flex h-11 w-11 items-center justify-center rounded-xl text-white shadow ${r.isSuperAdmin ? "bg-gradient-to-br from-[#6658f5] to-[#a78bfa]" : r.isActive ? "bg-gradient-to-br from-[#3b82f6] to-[#60a5fa]" : "bg-slate-400"}`}
                  >
                    <ShieldCheck size={20} />
                  </span>
                  <div>
                    <Link href={`/roles/${r.id}`} className="font-semibold hover:text-accent">
                      {r.name}
                    </Link>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                      {r.isSuperAdmin && <Pill className="bg-accent-soft text-accent">Every permission</Pill>}
                      {r.isActive ? <Pill className="bg-emerald-100/80 text-emerald-700">Enabled</Pill> : <Pill className="bg-rose-100/80 text-rose-700">Disabled</Pill>}
                    </div>
                  </div>
                </div>
                <Link href={`/roles/${r.id}#users`} className="inline-flex items-center gap-1.5 rounded-xl bg-white/60 px-3 py-1.5 text-sm hover:bg-white">
                  <Users size={14} className="text-muted" />
                  {r.userCount} user{r.userCount === 1 ? "" : "s"}
                </Link>
              </div>

              <div className="mt-4 text-[13px] text-muted">
                {r.isSuperAdmin ? "Every permission on every branch. Can't be edited, disabled or deleted." : lines.length ? lines.join(" · ") : "No permissions yet."}
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-1 border-t border-indigo-100/60 pt-3">
                <LinkButton href={`/roles/${r.id}`} variant="ghost" size="sm">
                  <Pencil size={14} /> {r.isSuperAdmin ? "View" : "Edit"}
                </LinkButton>
                <DuplicateRoleButton id={r.id} />
                {!r.isSuperAdmin && (
                  <ActionButton
                    action={setRoleActiveAction}
                    input={{ id: r.id, isActive: !r.isActive }}
                    variant="ghost"
                    confirm={
                      r.isActive
                        ? `Disable "${r.name}"? Its ${r.userCount} user(s) are signed out and can't log in until you enable it again. Nothing is deleted.`
                        : undefined
                    }
                    success={r.isActive ? "Role disabled" : "Role enabled"}
                  >
                    {r.isActive ? "Disable" : "Enable"}
                  </ActionButton>
                )}
                {!r.isSuperAdmin && r.userCount === 0 && (
                  <ActionButton action={deleteRoleAction} input={{ id: r.id }} variant="ghost" className="text-rose-600" confirm={`Delete the role "${r.name}"?`} success="Role deleted">
                    Delete
                  </ActionButton>
                )}
              </div>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
