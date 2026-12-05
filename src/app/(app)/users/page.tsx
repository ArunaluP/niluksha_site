import { asc } from "drizzle-orm";
import { Lock, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { Avatar, Card, PageHeader, Pill, StatusBadge, Table, Td, Th, niceDateTime } from "@/components/ui";
import { ActionButton } from "@/components/ui/client";
import { db } from "@/db";
import { branches } from "@/db/schema";
import { roleOptions } from "@/features/roles/service";
import { listUsers } from "@/features/users/service";
import { requirePermission } from "@/lib/dal";
import { hasPermission } from "@/lib/permissions";
import { unlockUserAction, updateUserAction } from "../_actions/access";
import { ResetPasswordButton, UserFormButton } from "./user-forms";

export const metadata = { title: "Users · CareLink" };

/** Days since a date, for "unused account" hints. */
const daysSince = (d: Date) => Math.floor((Date.now() - d.getTime()) / 86_400_000);

export default async function UsersPage() {
  const me = await requirePermission("users.manage");
  const [list, roles, branchList] = await Promise.all([
    listUsers({}),
    roleOptions(),
    db.select({ id: branches.id, name: branches.name, isActive: branches.isActive }).from(branches).orderBy(asc(branches.name)),
  ]);
  const canRoles = hasPermission(me, "roles.manage");

  return (
    <div>
      <PageHeader
        title="Users"
        subtitle="Staff logins, their role and branches"
        actions={<UserFormButton mode="create" roles={roles} branches={branchList} />}
      />
      <Card strong>
        <Table>
          <thead>
            <tr>
              <Th>User</Th>
              <Th>Role</Th>
              <Th>Branches</Th>
              <Th>Last login</Th>
              <Th>Status</Th>
              <Th />
            </tr>
          </thead>
          <tbody>
            {list.map((u) => {
              const unused = !u.lastLoginAt || daysSince(u.lastLoginAt) > 30;
              return (
                <tr key={u.id} className="hover:bg-white/50">
                  <Td className="min-w-[230px]">
                    <div className="flex items-center gap-2.5">
                      <Avatar name={u.name} size="sm" />
                      <div>
                        <div className="font-medium">
                          {u.name} {u.id === me.id && <span className="text-xs text-muted">(you)</span>}
                        </div>
                        <div className="text-xs text-muted">{u.email}</div>
                      </div>
                    </div>
                  </Td>
                  <Td>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {u.isSuperAdmin && <ShieldCheck size={14} className="text-accent" />}
                      {canRoles ? (
                        <Link href={`/roles/${u.roleId}`} className="hover:text-accent hover:underline">
                          {u.roleName}
                        </Link>
                      ) : (
                        u.roleName
                      )}
                      {!u.roleActive && <Pill className="bg-rose-100/80 text-rose-700">role disabled</Pill>}
                    </div>
                  </Td>
                  <Td className="max-w-[220px] text-muted">{u.isSuperAdmin ? "All" : u.branches.map((b) => b.name).join(", ") || "—"}</Td>
                  <Td className="whitespace-nowrap">
                    <div className={unused ? "text-amber-700" : "text-muted"}>{u.lastLoginAt ? niceDateTime(u.lastLoginAt) : "Never"}</div>
                    {u.lastLoginAt && unused && <div className="text-[11px] text-amber-700/80">{daysSince(u.lastLoginAt)} days ago</div>}
                  </Td>
                  <Td>
                    <div className="flex flex-col items-start gap-1">
                      <StatusBadge status={u.isActive ? "active" : "inactive"} />
                      {u.locked && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-rose-600" title={`Locked until ${niceDateTime(u.lockedUntil)}`}>
                          <Lock size={11} /> Locked
                        </span>
                      )}
                    </div>
                  </Td>
                  <Td className="text-right">
                    <div className="flex flex-wrap items-center justify-end gap-1">
                      {u.locked && (
                        <ActionButton action={unlockUserAction} input={{ id: u.id }} variant="secondary" success={`${u.name} unlocked`}>
                          Unlock
                        </ActionButton>
                      )}
                      <ResetPasswordButton id={u.id} name={u.name} />
                      {u.id !== me.id && (
                        <ActionButton
                          action={updateUserAction}
                          input={{ id: u.id, isActive: !u.isActive }}
                          variant="ghost"
                          confirm={u.isActive ? `Disable ${u.name}? They are signed out and can't log in until enabled again. Nothing is deleted.` : undefined}
                          success={u.isActive ? `${u.name} disabled` : `${u.name} enabled`}
                        >
                          {u.isActive ? "Disable" : "Enable"}
                        </ActionButton>
                      )}
                      <UserFormButton
                        mode="edit"
                        roles={roles}
                        branches={branchList}
                        isSelf={u.id === me.id}
                        user={{ id: u.id, name: u.name, email: u.email, roleId: u.roleId, branchIds: u.branches.map((b) => b.id), isActive: u.isActive }}
                      />
                    </div>
                  </Td>
                </tr>
              );
            })}
          </tbody>
        </Table>
      </Card>
    </div>
  );
}
