import {
  SITE_CONTENT_SCHEMAS,
  siteContentFrom,
  type LogoFile,
  type Picture,
  type SiteContent,
  type SiteContentKey,
} from "@/lib/site-content";
import { requireStaff } from "./auth";
import { ApiError, toApiError, unwrap } from "./client";
import { db, SITE_IMAGES_BUCKET } from "./supabase";

/**
 * The Website editor's side of the website's content (src/lib/site-content.ts): load it, save a part,
 * upload and remove pictures. The public pages read it through ./site-content-cache.ts instead, which
 * keeps a copy until a save refreshes it.
 */

/** The website's content as saved, over the built-in text. Uncached: for the editor. */
export async function loadSiteContent(): Promise<SiteContent> {
  const rows = unwrap(await db().from("site_content").select("key, value")) as { key: string; value: unknown }[];
  return siteContentFrom(rows);
}

/** Where a picture is shown from: the website's own file, or its public link in Storage. */
export function pictureUrl(picture: Picture): string | null {
  if (!picture) return null;
  if (picture.kind === "static") return picture.src;
  return db().storage.from(SITE_IMAGES_BUCKET).getPublicUrl(picture.path).data.publicUrl;
}

/**
 * Staff with the Website editor page: saves one part of the website, then asks the server to refresh
 * the public pages straight away (otherwise they show the old text for up to an hour).
 */
export async function saveSiteContent<K extends SiteContentKey>(key: K, value: SiteContent[K]): Promise<void> {
  await requireStaff();
  const parsed = SITE_CONTENT_SCHEMAS[key].safeParse(value);
  if (!parsed.success) throw new ApiError("Some fields are not filled in correctly", 400, "invalid_input");
  const { data, error } = await db().from("site_content").upsert({ key, value: parsed.data }).select("key");
  if (error) throw toApiError(error);
  // Row-level security quietly saves nothing for a role without the page.
  if (!data?.length) throw new ApiError("You are not allowed to do this", 403, "forbidden");

  const response = await fetch("/api/site-content/revalidate", { method: "POST" });
  if (!response.ok) throw new ApiError("Saved, but the website could not be refreshed. It updates within an hour.", response.status, "unknown");
}

/** Staff only: uploads a photo (a JPEG data URL, already scaled down by src/lib/image.ts) to the site-images bucket. */
export async function uploadSitePhoto(dataUrl: string, folder: "team" | "contact" | "tours"): Promise<Picture> {
  await requireStaff();
  const blob = await (await fetch(dataUrl)).blob();
  const path = `${folder}/${crypto.randomUUID()}.jpg`;
  const { error } = await db().storage.from(SITE_IMAGES_BUCKET).upload(path, blob, { contentType: "image/jpeg", upsert: false });
  if (error) throw new ApiError(`Could not upload the photo: ${error.message}`, 500, "unknown");
  return { kind: "upload", path };
}

/** The logo file types the site-images bucket takes, with the ending each is saved under. */
export const LOGO_TYPES = { "image/png": "png", "image/webp": "webp", "image/jpeg": "jpg" } as const;
/** The site-images bucket's size limit (…_site_content.sql). */
export const MAX_LOGO_BYTES = 5 * 1024 * 1024;

/**
 * Staff only: uploads a logo (Website editor → Branding) to the site-images bucket exactly as supplied, so a
 * see-through PNG stays see-through. Each upload gets a new name, so links to an old one never show the new one.
 */
export async function uploadLogoFile(file: File, size: { width: number; height: number }): Promise<LogoFile> {
  await requireStaff();
  const ending = LOGO_TYPES[file.type as keyof typeof LOGO_TYPES];
  if (!ending) throw new ApiError("Not a PNG, WebP or JPG file", 400, "invalid_input");
  const path = `branding/${crypto.randomUUID()}.${ending}`;
  const { error } = await db().storage.from(SITE_IMAGES_BUCKET).upload(path, file, { contentType: file.type, upsert: false });
  if (error) throw new ApiError(`Could not upload the logo: ${error.message}`, 500, "unknown");
  return { kind: "upload", path, width: size.width, height: size.height };
}

/** Staff only: removes uploaded photos no longer used. Best effort: a leftover file harms nothing. */
export async function removeSitePhotos(paths: string[]): Promise<void> {
  if (paths.length === 0) return;
  const { error } = await db().storage.from(SITE_IMAGES_BUCKET).remove(paths);
  if (error) console.warn("Could not remove old photos", { paths, error });
}

/** The uploaded files a part uses, to remove the ones a save replaced. */
export function uploadedPaths(value: unknown): string[] {
  const found: string[] = [];
  const walk = (node: unknown) => {
    if (Array.isArray(node)) node.forEach(walk);
    else if (node && typeof node === "object") {
      const record = node as Record<string, unknown>;
      if (record.kind === "upload" && typeof record.path === "string") found.push(record.path);
      else Object.values(record).forEach(walk);
    }
  };
  walk(value);
  return found;
}
