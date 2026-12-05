"use client";

import { Check } from "lucide-react";
import { cn } from "@/components/ui";

/** Pick one or more branches: toggle chips, plus "All" / "None" shortcuts. */
export function BranchPicker({
  branches,
  value,
  onChange,
  disabled,
}: {
  branches: { id: number; name: string; isActive?: boolean }[];
  value: number[];
  onChange: (ids: number[]) => void;
  disabled?: boolean;
}) {
  const toggle = (id: number) => onChange(value.includes(id) ? value.filter((v) => v !== id) : [...value, id]);
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1.5">
        {branches.map((b) => {
          const on = value.includes(b.id);
          return (
            <button
              key={b.id}
              type="button"
              disabled={disabled}
              onClick={() => toggle(b.id)}
              aria-pressed={on}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[13px] font-medium transition disabled:opacity-50",
                on ? "border-accent/40 bg-accent-soft text-accent" : "border-white/80 bg-white/60 text-ink/70 hover:bg-white hover:text-ink",
              )}
            >
              <span className={cn("flex h-4 w-4 items-center justify-center rounded-full border", on ? "border-accent bg-accent text-white" : "border-slate-300")}>
                {on && <Check size={11} strokeWidth={3} />}
              </span>
              {b.name}
              {b.isActive === false && <span className="text-[11px] text-muted">(inactive)</span>}
            </button>
          );
        })}
      </div>
      {branches.length > 2 && !disabled && (
        <div className="flex gap-3 text-xs">
          <button type="button" className="text-accent hover:underline" onClick={() => onChange(branches.map((b) => b.id))}>
            Select all
          </button>
          <button type="button" className="text-muted hover:text-ink hover:underline" onClick={() => onChange([])}>
            Clear
          </button>
        </div>
      )}
    </div>
  );
}
