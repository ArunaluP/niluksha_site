"use client";

import { Camera, Check, Download, ImageUp, Loader2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { addEmployeeDocumentAction, removeEmployeeDocumentAction } from "@/app/(app)/_actions/records";
import { Button, cn } from "@/components/ui";
import { Dialog } from "@/components/ui/client";
import { DOC_IMAGE_SIDE, DOC_IMAGES_MAX, DOCUMENTS, type DocumentKey } from "@/features/employees/registration";

/** A saved image (id) or a new one waiting to be uploaded on Save (data). */
export type DocImage = { id?: number; data?: string };
export type DocImages = Record<DocumentKey, DocImage[]>;

const TARGET_BYTES = 520 * 1024; // the server accepts up to 700 KB

export const docImageUrl = (id: number) => `/api/employee-documents/${id}`;
const srcOf = (img: DocImage) => img.data ?? docImageUrl(img.id!);

export function initialDocImages(saved: { id: number; docKey: string }[]): DocImages {
  const out = Object.fromEntries(DOCUMENTS.map((d) => [d.key, [] as DocImage[]])) as DocImages;
  for (const s of saved) out[s.docKey as DocumentKey]?.push({ id: s.id });
  return out;
}

/** Longest side ≤ DOC_IMAGE_SIDE, JPEG, quality lowered until it is about 500 KB or less. */
function toJpeg(src: CanvasImageSource, w: number, h: number) {
  const scale = Math.min(1, DOC_IMAGE_SIDE / Math.max(w, h));
  const c = document.createElement("canvas");
  c.width = Math.round(w * scale);
  c.height = Math.round(h * scale);
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#fff"; // transparent PNGs → white paper
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(src, 0, 0, c.width, c.height);
  let q = 0.85;
  let url = c.toDataURL("image/jpeg", q);
  while (url.length * 0.75 > TARGET_BYTES && q > 0.4) {
    q -= 0.1;
    url = c.toDataURL("image/jpeg", q);
  }
  return url;
}

function fileToJpeg(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(toJpeg(img, img.naturalWidth, img.naturalHeight));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error(`"${file.name}" could not be opened as a picture.`));
    };
    img.src = url;
  });
}

/**
 * "Documents received": for each document, up to 5 images (file or webcam).
 * A document is ticked while it has at least one image. New / removed images are
 * kept here and saved by `saveDocumentChanges` after the employee is saved.
 */
export function DocumentImagesField({
  value,
  onChange,
  onRemoveSaved,
  legacyTicks,
}: {
  value: DocImages;
  onChange: (v: DocImages) => void;
  /** A saved image was removed (deleted on Save). */
  onRemoveSaved: (id: number) => void;
  /** Ticked before images were added to the system (shown with a note). */
  legacyTicks?: Partial<Record<DocumentKey, boolean>>;
}) {
  const [camFor, setCamFor] = useState<DocumentKey | null>(null);
  const [view, setView] = useState<DocImage | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const fileFor = useRef<DocumentKey | null>(null);

  const add = (key: DocumentKey, data: string[]) => {
    const room = DOC_IMAGES_MAX - value[key].length;
    if (data.length > room) setProblem(`Up to ${DOC_IMAGES_MAX} images per document: ${data.length - room} not added.`);
    onChange({ ...value, [key]: [...value[key], ...data.slice(0, Math.max(0, room)).map((d) => ({ data: d }))] });
  };

  async function pickFiles(files: FileList | null) {
    const key = fileFor.current;
    if (!key || !files?.length) return;
    setProblem(null);
    const imgs = [...files].filter((f) => /^image\/(jpeg|png|webp)$/.test(f.type));
    if (imgs.length < files.length) setProblem("Only pictures (JPG, PNG) can be added.");
    try {
      add(key, await Promise.all(imgs.map(fileToJpeg)));
    } catch (e) {
      setProblem((e as Error).message);
    }
    if (fileRef.current) fileRef.current.value = "";
  }

  function remove(key: DocumentKey, i: number) {
    const img = value[key][i];
    if (img.id) onRemoveSaved(img.id);
    onChange({ ...value, [key]: value[key].filter((_, j) => j !== i) });
  }

  return (
    <div className="space-y-2">
      <div className="grid gap-2 sm:grid-cols-2">
        {DOCUMENTS.map((d) => {
          const imgs = value[d.key];
          const on = imgs.length > 0;
          const legacy = !on && legacyTicks?.[d.key];
          const full = imgs.length >= DOC_IMAGES_MAX;
          return (
            <div key={d.key} className={cn("rounded-xl border p-3 transition", on ? "border-emerald-200 bg-emerald-50/70" : "border-white bg-white/55")}>
              <div className="flex items-center gap-3">
                <span className={cn("flex h-5 w-5 shrink-0 items-center justify-center rounded-md border-2", on ? "border-emerald-500 bg-emerald-500 text-white" : "border-[#c7cbee] bg-white")}>
                  {on && <Check size={13} strokeWidth={3} />}
                </span>
                <span className={cn("flex-1 text-sm", on ? "text-emerald-900" : "text-ink/85")}>{d.label}</span>
                <span className="text-[11px] text-muted">
                  {imgs.length}/{DOC_IMAGES_MAX}
                </span>
              </div>
              {legacy && <p className="mt-1.5 pl-8 text-[11px] text-amber-700">Ticked earlier, no image yet</p>}

              {imgs.length > 0 && (
                <div className="mt-2.5 flex flex-wrap gap-2 pl-8">
                  {imgs.map((img, i) => (
                    <div key={img.id ?? `n${i}`} className="group relative">
                      <button type="button" onClick={() => setView(img)} className="block h-14 w-14 overflow-hidden rounded-lg border border-white bg-white shadow-sm" title="View">
                        {/* eslint-disable-next-line @next/next/no-img-element -- data URL or our own image API */}
                        <img src={srcOf(img)} alt={`${d.label} ${i + 1}`} className="h-full w-full object-cover" />
                      </button>
                      {!img.id && <span className="absolute bottom-0.5 left-0.5 rounded bg-accent px-1 text-[9px] font-medium text-white">new</span>}
                      <button
                        type="button"
                        onClick={() => remove(d.key, i)}
                        aria-label="Remove image"
                        className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-white text-rose-600 shadow ring-1 ring-rose-100 hover:bg-rose-50"
                      >
                        <X size={12} strokeWidth={2.5} />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <div className="mt-2.5 flex gap-1.5 pl-8">
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={full}
                  onClick={() => {
                    fileFor.current = d.key;
                    fileRef.current?.click();
                  }}
                >
                  <ImageUp size={14} /> Upload
                </Button>
                <Button type="button" size="sm" variant="ghost" disabled={full} onClick={() => setCamFor(d.key)}>
                  <Camera size={14} /> Camera
                </Button>
              </div>
            </div>
          );
        })}
      </div>
      <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" multiple className="hidden" onChange={(e) => void pickFiles(e.target.files)} />
      {problem ? (
        <p className="text-xs text-rose-600">{problem}</p>
      ) : (
        <p className="text-xs text-muted">An attachment is ticked when it has an image. Up to {DOC_IMAGES_MAX} images each (e.g. front and back of a card). Saved with the form.</p>
      )}

      {camFor && (
        <DocCamera
          title={DOCUMENTS.find((d) => d.key === camFor)!.label}
          left={DOC_IMAGES_MAX - value[camFor].length}
          onCapture={(data) => add(camFor, [data])}
          onClose={() => setCamFor(null)}
        />
      )}

      <Dialog open={!!view} onClose={() => setView(null)} title="Document image" wide>
        {view && (
          <div className="space-y-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={srcOf(view)} alt="" className="mx-auto max-h-[70vh] rounded-lg object-contain" />
            {view.id && (
              <div className="flex justify-end">
                <a href={`${docImageUrl(view.id)}?download=1`} className="inline-flex items-center gap-1.5 text-sm text-accent hover:underline">
                  <Download size={14} /> Download
                </a>
              </div>
            )}
          </div>
        )}
      </Dialog>
    </div>
  );
}

/** Webcam in a dialog: each "Capture" adds one image; stays open for the next page. */
function DocCamera({ title, left, onCapture, onClose }: { title: string; left: number; onCapture: (data: string) => void; onClose: () => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [taken, setTaken] = useState(0);
  const remaining = left - taken;

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
        setProblem("The camera only works on a secure (https://) address or on localhost. Use “Upload” instead.");
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1920 }, height: { ideal: 1080 }, facingMode: "environment" }, audio: false });
        if (cancelled) return stream.getTracks().forEach((t) => t.stop());
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        setReady(true);
      } catch (e) {
        const name = (e as DOMException)?.name;
        setProblem(
          name === "NotAllowedError"
            ? "Camera access was blocked. Allow the camera in the browser's address bar and try again."
            : name === "NotFoundError" || name === "OverconstrainedError"
              ? "No camera was found. Use “Upload” instead."
              : name === "NotReadableError"
                ? "The camera is being used by another program. Close it and try again."
                : "The camera could not be started. Use “Upload” instead.",
        );
      }
    })();
    return () => {
      cancelled = true;
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  function capture() {
    const v = videoRef.current;
    if (!v || !v.videoWidth || remaining <= 0) return;
    onCapture(toJpeg(v, v.videoWidth, v.videoHeight));
    setTaken((n) => n + 1);
  }

  return (
    <Dialog open onClose={onClose} title={`Camera · ${title}`} subtitle="Hold the document flat, fill the frame, good light." wide>
      <div className="space-y-3">
        <div className="relative overflow-hidden rounded-xl bg-black/80">
          <video ref={videoRef} muted playsInline className="mx-auto max-h-[60vh] w-full object-contain" />
          {!ready && !problem && (
            <div className="absolute inset-0 flex items-center justify-center text-white/80">
              <Loader2 className="animate-spin" />
            </div>
          )}
        </div>
        {problem && <p className="text-sm text-rose-600">{problem}</p>}
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs text-muted">{taken > 0 ? `${taken} taken · ${remaining} more allowed` : `Up to ${left} more`}</span>
          <div className="flex gap-2">
            <Button type="button" variant="ghost" onClick={onClose}>
              Done
            </Button>
            <Button type="button" onClick={capture} disabled={!ready || remaining <= 0}>
              <Camera size={15} /> Capture
            </Button>
          </div>
        </div>
      </div>
    </Dialog>
  );
}

/**
 * After the employee is saved: delete removed images, upload new ones (one request each).
 * Returns the problems (empty = all saved).
 */
export async function saveDocumentChanges(employeeId: number, value: DocImages, removed: number[], onProgress?: (done: number, total: number) => void) {
  const uploads = DOCUMENTS.flatMap((d) => value[d.key].filter((i) => i.data).map((i) => ({ docKey: d.key, image: i.data! })));
  const total = removed.length + uploads.length;
  const problems: string[] = [];
  let done = 0;
  for (const docId of removed) {
    const r = await removeEmployeeDocumentAction({ id: docId });
    if (!r.ok) problems.push(r.error);
    onProgress?.(++done, total);
  }
  for (const u of uploads) {
    const r = await addEmployeeDocumentAction({ employeeId, ...u });
    if (!r.ok) problems.push(`${DOCUMENTS.find((d) => d.key === u.docKey)!.label}: ${r.error}`);
    onProgress?.(++done, total);
  }
  return problems;
}
