import cyberspaceMark from "@/assets/brand/cyberspace-mark.png";
import { cn } from "@/components/ui";

/** Small "CareLink powered by CYBERSPACE SOLUTIONS" line with the CYBERSPACE mark (login + every staff page; hidden when printing). */
export function PoweredBy({ className }: { className?: string }) {
  return (
    <p className={cn("no-print flex items-center justify-center gap-1.5 text-[11px] text-muted", className)}>
      <span className="font-semibold text-accent">CareLink</span>
      <span>powered by</span>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={cyberspaceMark.src} alt="" width={16} height={16} className="h-4 w-4 object-contain" />
      <span className="font-semibold tracking-wide text-ink/80">CYBERSPACE SOLUTIONS</span>
    </p>
  );
}
