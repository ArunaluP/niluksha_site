"use client";

import { ImageUp, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { removeLogoAction, saveLogoAction } from "@/app/(app)/_actions/records";
import { Button } from "@/components/ui";

/** Longest side in px: the logo prints on the ID card; the icon is only ever small. */
const MAX_SIDE = { logo: 600, icon: 256 } as const;

const TEXT = {
  logo: {
    label: "Full logo",
    help: "Login page, booking and invoice links, employee ID card. A PNG with a transparent background looks best.",
    empty: "No logo",
  },
  icon: {
    label: "Small icon",
    help: "Square symbol for the menu (top-left) and the browser tab. Use the symbol only, without text. Without one, the heart icon is shown.",
    empty: "Heart icon",
  },
} as const;

/** Reads the chosen file and resizes it in the browser (PNG keeps a transparent background). */
function toDataUrl(file: File, maxSide: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(img.width * scale));
      c.height = Math.max(1, Math.round(img.height * scale));
      c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL("image/png"));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("The file could not be read as an image."));
    };
    img.src = url;
  });
}

/** One brand image in Settings: the full logo or the small icon. */
export function LogoCard({ kind, version }: { kind: "logo" | "icon"; version: number | null }) {
  const t = TEXT[kind];
  const input = useRef<HTMLInputElement>(null);
  const [v, setV] = useState(version);
  const [pending, start] = useTransition();
  const router = useRouter();

  function pick(file: File | undefined) {
    if (!file) return;
    if (!/^image\/(png|jpeg|webp)$/.test(file.type)) return void toast.error("Choose a PNG, JPG or WebP image.");
    start(async () => {
      try {
        const r = await saveLogoAction({ logo: await toDataUrl(file, MAX_SIDE[kind]), kind });
        if (!r.ok) return void toast.error(r.error);
        setV(r.data.version);
        toast.success(`${t.label} saved`);
        router.refresh();
      } catch (e) {
        toast.error((e as Error).message);
      } finally {
        if (input.current) input.current.value = "";
      }
    });
  }

  return (
    <div className="flex flex-wrap items-center gap-5">
      <div className="flex h-24 w-40 items-center justify-center rounded-2xl border border-dashed border-[#c7cbee] bg-white/70 p-3">
        {v ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={`/api/settings/logo?kind=${kind}&v=${v}`} alt={t.label} className="max-h-full max-w-full object-contain" />
        ) : (
          <span className="text-xs text-muted">{t.empty}</span>
        )}
      </div>
      <div className="space-y-2">
        <div className="text-sm font-semibold">{t.label}</div>
        <p className="max-w-sm text-sm text-muted">{t.help}</p>
        <div className="flex gap-2">
          <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => pick(e.target.files?.[0])} />
          <Button variant="secondary" disabled={pending} onClick={() => input.current?.click()}>
            <ImageUp size={15} /> {pending ? "Saving…" : v ? "Change" : "Upload"}
          </Button>
          {v && (
            <Button
              variant="ghost"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  const r = await removeLogoAction({ kind });
                  if (!r.ok) return void toast.error(r.error);
                  setV(null);
                  toast.success(`${t.label} removed`);
                  router.refresh();
                })
              }
            >
              <Trash2 size={15} /> Remove
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
