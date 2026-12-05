import { HeartPulse } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/components/ui";

/**
 * The company's small icon (Settings → Logo → Small icon) on a white tile,
 * or the built-in purple heart when none was uploaded.
 */
export function BrandIcon({ src, className, iconSize = 18, children }: { src: string | null; className?: string; iconSize?: number; children?: ReactNode }) {
  return (
    <span
      className={cn(
        "relative flex shrink-0 items-center justify-center overflow-hidden rounded-xl shadow-md",
        src ? "bg-white p-[3px] ring-1 ring-[#e4e6fb]" : "bg-gradient-to-br from-[#6658f5] to-[#a78bfa] text-white",
        className,
      )}
    >
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" className="h-full w-full object-contain" />
      ) : (
        <HeartPulse size={iconSize} />
      )}
      {children}
    </span>
  );
}
