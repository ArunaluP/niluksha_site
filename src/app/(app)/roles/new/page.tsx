import { asc } from "drizzle-orm";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { PageHeader } from "@/components/ui";
import { db } from "@/db";
import { branches } from "@/db/schema";
import { requirePermission } from "@/lib/dal";
import { RoleEditor } from "../role-editor";

export const metadata = { title: "New role · CareLink" };

export default async function NewRolePage() {
  await requirePermission("roles.manage");
  const branchList = await db.select({ id: branches.id, name: branches.name, isActive: branches.isActive }).from(branches).orderBy(asc(branches.name));
  return (
    <div>
      <Link href="/roles" className="mb-3 inline-flex items-center gap-1 text-sm text-muted hover:text-ink">
        <ArrowLeft size={15} /> Roles
      </Link>
      <PageHeader title="New role" subtitle="Tick what this role may do. Branch-aware permissions also need their branches." />
      <RoleEditor initialName="" initialGrants={[]} branches={branchList} />
    </div>
  );
}
