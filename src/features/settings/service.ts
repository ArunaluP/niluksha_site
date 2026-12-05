import "server-only";
import { eq, inArray, sql } from "drizzle-orm";
import * as z from "zod";
import { diff, noteActivity } from "@/lib/activity";
import { db } from "@/db";
import { appImages, settings } from "@/db/schema";
import type { CurrentUser } from "@/lib/dal";
import { getSettings } from "@/lib/settings";
import { AppError } from "@/lib/errors";
import { optText } from "@/lib/validation";

/** Only these keys can be changed through the API. (Prices live in Packages.) */
export const SettingsUpdateSchema = z
  .object({
    company_name: optText(255),
    /** Company name in Sinhala, for the Sinhala registration form ("" clears it → the English name is used). */
    company_name_si: z.string().trim().max(255).optional(),
    company_address: optText(255),
    company_phone: optText(255),
    /** Where customers open invoice links from WhatsApp, e.g. https://care.example.lk ("" clears it). */
    public_base_url: z
      .string()
      .trim()
      .max(200)
      .transform((v) => v.replace(/\/+$/, ""))
      .refine((v) => v === "" || /^https?:\/\/[a-z0-9.-]+(:\d+)?(\/[\w./-]*)?$/i.test(v), {
        message: "Enter the full address people open the system with, e.g. https://care.example.lk",
      })
      .optional(),
  })
  .strict();

export { getSettings };

export async function updateSettings(input: z.infer<typeof SettingsUpdateSchema>, user: CurrentUser) {
  const entries = Object.entries(input).filter(([, v]) => v !== undefined) as [string, string][];
  const before = await getSettings();
  // "" is allowed only for the public address and the Sinhala name (clears them); the others ignore empty values.
  for (const [settingKey, value] of entries) {
    await db
      .insert(settings)
      .values({ settingKey, value, updatedBy: user.id })
      .onDuplicateKeyUpdate({ set: { value, updatedBy: user.id, updatedAt: sql`CURRENT_TIMESTAMP` } });
  }
  const after = await getSettings();
  noteActivity({
    summary: "Updated company settings",
    entity: { type: "settings" },
    changes: diff(before, after, {
      company_name: "Company name",
      company_name_si: "Company name (Sinhala)",
      company_address: "Address",
      company_phone: "Phone",
      public_base_url: "Public address",
    }),
  });
  return after;
}

// ---------------------------------------------------------------- Company logo + icon
export const LOGO_MAX_BYTES = 600 * 1024;

/**
 * Two brand images, both uploaded in Settings:
 *   logo  the full logo (login page, customer links, ID card)
 *   icon  a small square symbol (sidebar, browser tab). Falls back to the built-in heart.
 */
export const BRAND_IMAGES = ["logo", "icon"] as const;
export type BrandImage = (typeof BRAND_IMAGES)[number];
const KindSchema = z.enum(BRAND_IMAGES).default("logo");

/** The image sent from the browser as a data URL (resized there; PNG keeps a transparent background). */
export const LogoSchema = z.object({
  logo: z.string().regex(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/, { error: "Choose a PNG, JPG or WebP image." }),
  kind: KindSchema,
});
export const RemoveLogoSchema = z.object({ kind: KindSchema });

/** Reads ?kind= from a URL ("logo" when missing or unknown). */
export function brandImageKind(value: string | null): BrandImage {
  return value === "icon" ? "icon" : "logo";
}

const MAGIC: Record<string, (b: Buffer) => boolean> = {
  "image/png": (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  "image/jpeg": (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  "image/webp": (b) => b.subarray(0, 4).toString("ascii") === "RIFF" && b.subarray(8, 12).toString("ascii") === "WEBP",
};

/** The image bytes, or null when none was uploaded. */
export async function getLogo(kind: BrandImage = "logo") {
  const [row] = await db.select({ mime: appImages.mime, data: appImages.data, updatedAt: appImages.updatedAt }).from(appImages).where(eq(appImages.imageKey, kind));
  return row ?? null;
}

/** When the image last changed (for ?v= so browsers load a new one), or null. */
export async function logoVersion(kind: BrandImage = "logo") {
  const [row] = await db.select({ updatedAt: appImages.updatedAt }).from(appImages).where(eq(appImages.imageKey, kind));
  return row ? row.updatedAt.getTime() : null;
}

/** Both versions in one query: { logo, icon } (null = not uploaded). Never throws, so a page still opens if the DB is busy. */
export async function brandVersions(): Promise<Record<BrandImage, number | null>> {
  try {
    const rows = await db.select({ key: appImages.imageKey, updatedAt: appImages.updatedAt }).from(appImages).where(inArray(appImages.imageKey, [...BRAND_IMAGES]));
    const v = (k: BrandImage) => rows.find((r) => r.key === k)?.updatedAt.getTime() ?? null;
    return { logo: v("logo"), icon: v("icon") };
  } catch {
    return { logo: null, icon: null };
  }
}

/** The URL of a brand image, or null when none was uploaded. */
export function brandUrl(kind: BrandImage, version: number | null) {
  return version ? `/api/settings/logo?kind=${kind}&v=${version}` : null;
}

export async function saveLogo(dataUrl: string, user: CurrentUser, kind: BrandImage = "logo") {
  const [head, b64] = dataUrl.split(",", 2);
  const mime = head.slice(5, head.indexOf(";"));
  const data = Buffer.from(b64, "base64");
  if (!MAGIC[mime]?.(data)) throw new AppError("The file is not a valid image.");
  if (data.length > LOGO_MAX_BYTES) throw new AppError(`The image is too large (max ${Math.round(LOGO_MAX_BYTES / 1024)} KB).`);
  await db
    .insert(appImages)
    .values({ imageKey: kind, mime, data, updatedBy: user.id })
    .onDuplicateKeyUpdate({ set: { mime, data, updatedBy: user.id, updatedAt: sql`CURRENT_TIMESTAMP` } });
  noteActivity({
    summary: `Uploaded a new company ${kind === "icon" ? "small icon" : "logo"} (${Math.round(data.length / 1024)} KB)`,
    entity: { type: "settings", ref: kind },
  });
  return { version: await logoVersion(kind) };
}

export async function removeLogo(kind: BrandImage = "logo") {
  await db.delete(appImages).where(eq(appImages.imageKey, kind));
  noteActivity({ summary: `Removed the company ${kind === "icon" ? "small icon" : "logo"}`, entity: { type: "settings", ref: kind } });
  return { version: null };
}
