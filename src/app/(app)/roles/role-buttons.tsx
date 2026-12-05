"use client";

import { Copy } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui";
import { duplicateRoleAction } from "../_actions/access";

/** Copy a role and open the copy to adjust it. */
export function DuplicateRoleButton({ id, size = "sm" }: { id: number; size?: "sm" | "md" }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button
      variant="ghost"
      size={size}
      disabled={pending}
      onClick={() =>
        start(async () => {
          const r = await duplicateRoleAction({ id });
          if (!r.ok) return void toast.error(r.error);
          toast.success(`Created "${r.data.name}"`);
          router.push(`/roles/${r.data.id}`);
        })
      }
    >
      <Copy size={14} /> {pending ? "Copying…" : "Duplicate"}
    </Button>
  );
}
