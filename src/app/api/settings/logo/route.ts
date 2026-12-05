import type { NextRequest } from "next/server";
import { brandImageKind, getLogo, LogoSchema, RemoveLogoSchema, removeLogo, saveLogo } from "@/features/settings/service";
import { api, errorResponse, fail, readBody } from "@/lib/api";

/**
 * GET    /api/settings/logo?kind=logo|icon   the brand image. PUBLIC: the login page, the customer
 *                                            links (/b, /i) and the browser tab show it before sign-in.
 *                                            No icon uploaded → the built-in heart (SVG). No logo → 404.
 * PUT    { logo: "data:image/png;base64,…", kind?: "logo"|"icon" }   (settings.manage)
 * DELETE { kind?: "logo"|"icon" }                                      (settings.manage)
 */
export async function GET(req: NextRequest) {
  try {
    const kind = brandImageKind(req.nextUrl.searchParams.get("kind"));
    const img = await getLogo(kind);
    const cache = req.nextUrl.searchParams.has("v") ? "public, max-age=31536000, immutable" : "public, max-age=300";
    if (!img) {
      if (kind === "icon") return new Response(DEFAULT_ICON, { headers: { "Content-Type": "image/svg+xml", "Cache-Control": "public, max-age=300" } });
      return fail(404, "Logo not found.");
    }
    return new Response(new Uint8Array(img.data), { headers: { "Content-Type": img.mime, "Cache-Control": cache, "X-Content-Type-Options": "nosniff" } });
  } catch (err) {
    return errorResponse(err);
  }
}

export const PUT = api({ permission: "settings.manage" }, async ({ req, user }) => {
  const { logo, kind } = await readBody(req, LogoSchema);
  return saveLogo(logo, user, kind);
});

export const DELETE = api({ permission: "settings.manage" }, async ({ req }) => removeLogo((await readBody(req, RemoveLogoSchema)).kind));

/** The built-in heart (same as the sidebar's default), used as the browser tab icon until one is uploaded. */
const DEFAULT_ICON = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#6658f5"/><stop offset="1" stop-color="#a78bfa"/></linearGradient></defs><rect width="32" height="32" rx="8" fill="url(#g)"/><g transform="translate(4 4)" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/><path d="M3.22 12H9.5l.5-1 2 4.5 2-7 1.5 3.5h5.27"/></g></svg>`;
