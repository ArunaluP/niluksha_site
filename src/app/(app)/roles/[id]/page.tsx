import { asc } from "drizzle-orm";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Avatar, Card, CardHeader, EmptyState, PageHeader, Pill, StatusBadge, Table, Td, Th, niceDateTime } from "@/components/ui";
import { ActionButton } from "@/components/ui/client";
import { db } from "@/db";
import { branches } from "@/db/schema";
import { getRole } from "@/features/roles/service";
import { requirePermission } from "@/lib/dal";
import { NotFoundError } from "@/lib/errors";
import { isPermission, type RoleGrant } from "@/lib/permission-catalog";
import { hasPermission } from "@/lib/permissions";
import { setRoleActiveAction } from "../../_actions/access";
import { DuplicateRoleButton } from "../role-buttons";
import { RoleEditor } from "../role-editor";

export const metadata = { title: "Role · CareLink" };

export default async function RolePage({ params }: PageProps<"/roles/[id]">) {
  const me = await requirePermission("roles.manage");
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const [role, branchList] = await Promise.all([
    getRole(id).catch((e) => {
      if (e instanceof NotFoundError) notFound();
      throw e;
    }),
    db.select({ id: branches.id, name: branches.name, isActive: branches.isActive }).from(branches).orderBy(asc(branches.name)),
  ]);
  const grants: RoleGrant[] = role.grants.filter((g) => isPermission(g.permission)) as RoleGrant[];
  const canUsers = hasPermission(me, "users.manage");

  return (
    <div>
      <Link href="/roles" className="mb-3 inline-flex items-center gap-1 text-sm text-muted hover:text-ink">
        <ArrowLeft size={15} /> Roles
      </Link>
      <PageHeader
        title={role.name}
        subtitle={
          <span className="inline-flex flex-wrap items-center gap-1.5">
            {role.isSuperAdmin && (
              <Pill className="bg-accent-soft text-accent">
                <ShieldCheck size={11} className="mr-1" /> Every permission
              </Pill>
            )}
            {role.isActive ? <Pill className="bg-emerald-100/80 text-emerald-700">Enabled</Pill> : <Pill className="bg-rose-100/80 text-rose-700">Disabled — its users can&apos;t log in</Pill>}
          </span>
        }
        actions={
          <div className="flex flex-wrap gap-2">
            <DuplicateRoleButton id={role.id} size="md" />
            {!role.isSuperAdmin && (
              <ActionButton
                action={setRoleActiveAction}
                input={{ id: role.id, isActive: !role.isActive }}
                size="md"
                confirm={role.isActive ? `Disable "${role.name}"? Its users are signed out and can't log in until you enable it again. Nothing is deleted.` : undefined}
                success={role.isActive ? "Role disabled" : "Role enabled"}
              >
                {role.isActive ? "Disable role" : "Enable role"}
              </ActionButton>
            )}
          </div>
        }
      />

      <RoleEditor key={role.updatedAt.toISOString()} roleId={role.isSuperAdmin ? undefined : role.id} initialName={role.name} initialGrants={grants} branches={branchList} readOnly={role.isSuperAdmin} />

      <Card strong className="mt-6">
        <div id="users" className="scroll-mt-6" />
        <CardHeader title="Users in this role" subtitle={`${role.users.length} user${role.users.length === 1 ? "" : "s"}${canUsers ? " · change a user's role on the Users page" : ""}`} />
        {role.users.length === 0 ? (
          <EmptyState title="Nobody has this role yet" text="Give it to a user on the Users page." />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>User</Th>
                <Th>Last login</Th>
                <Th>Status</Th>
              </tr>
            </thead>
            <tbody>
              {role.users.map((u) => (
                <tr key={u.id} className="hover:bg-white/50">
                  <Td>
                    <div className="flex items-center gap-2.5">
                      <Avatar name={u.name} size="sm" />
                      <div>
                        <div className="font-medium">{u.name}</div>
                        <div className="text-xs text-muted">{u.email}</div>
                      </div>
                    </div>
                  </Td>
                  <Td className="whitespace-nowrap text-muted">{u.lastLoginAt ? niceDateTime(u.lastLoginAt) : "Never"}</Td>
                  <Td>
                    <StatusBadge status={u.isActive ? "active" : "inactive"} />
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
    </div>
  );
}
