import type { RentalPhoto, RentalPhotoSection } from "@/types";
import { requireStaff } from "./auth";
import { ApiError, toApiError, unwrap } from "./client";
import { toRentalPhoto, type RentalPhotoRow } from "./rows";
import { db, isSupabaseConfigured, SITE_IMAGES_BUCKET } from "./supabase";

/** The longest description a renter photo may have (the database's limit). */
export const MAX_RENTAL_CAPTION_LENGTH = 200;
/** The largest file the site-images bucket takes (…_site_content.sql). Larger photos are scaled down first. */
export const MAX_RENTAL_PHOTO_BYTES = 5 * 1024 * 1024;

const EXTENSIONS: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

/** The public link to a renter photo in Supabase Storage. */
function photoUrl(path: string): string {
  return db().storage.from(SITE_IMAGES_BUCKET).getPublicUrl(path).data.publicUrl;
}

const toPhoto = (row: RentalPhotoRow) => toRentalPhoto(row, photoUrl(row.photo_path));

/**
 * The renter photos staff switched on, newest first, for the home page's two carousels (each takes its section's). Without a Supabase
 * connection there are none, so the carousel shows its empty frames.
 */
export async function listPublishedRentalPhotos(): Promise<RentalPhoto[]> {
  if (!isSupabaseConfigured()) return [];
  const rows = unwrap(
    await db().from("rental_photos").select("*").eq("published", true).order("created_at", { ascending: false }),
  ) as RentalPhotoRow[];
  return rows.map(toPhoto);
}

/** Staff with the Website editor page: every renter photo, shown or not, newest first. */
export async function listRentalPhotos(): Promise<RentalPhoto[]> {
  await requireStaff();
  const rows = unwrap(await db().from("rental_photos").select("*").order("created_at", { ascending: false })) as RentalPhotoRow[];
  return rows.map(toPhoto);
}

export interface RentalPhotoInput {
  /** The photo as picked (stored as it is), or a scaled-down JPEG (src/lib/image.ts) when it was too large. */
  photo: Blob;
  caption: string;
  published: boolean;
  section: RentalPhotoSection;
}

/** Staff with the Website editor page: uploads a renter photo and adds it to the list. */
export async function addRentalPhoto(input: RentalPhotoInput): Promise<RentalPhoto> {
  await requireStaff();
  const caption = input.caption.trim();
  if (caption.length > MAX_RENTAL_CAPTION_LENGTH) throw new ApiError("The description is too long", 400, "invalid_input");
  const extension = EXTENSIONS[input.photo.type];
  if (!extension) throw new ApiError("Please choose a JPG, PNG or WebP photo", 400, "invalid_input");

  const path = `rentals/${crypto.randomUUID()}.${extension}`;
  const upload = await db().storage.from(SITE_IMAGES_BUCKET).upload(path, input.photo, { contentType: input.photo.type, upsert: false });
  if (upload.error) throw new ApiError(`Could not upload the photo: ${upload.error.message}`, 500, "unknown");

  const { data, error } = await db()
    .from("rental_photos")
    .insert({ photo_path: path, caption, published: input.published, section: input.section })
    .select("*")
    .single();
  if (error) {
    await deletePhotoFile(path);
    throw toApiError(error);
  }
  return toPhoto(data as RentalPhotoRow);
}

/** Staff with the Website editor page: show or hide one renter photo on the website. */
export async function setRentalPhotoPublished(id: string, published: boolean): Promise<RentalPhoto> {
  await requireStaff();
  const row = unwrap(await db().from("rental_photos").update({ published }).eq("id", id).select("*").single()) as RentalPhotoRow;
  return toPhoto(row);
}

/** Staff with the Website editor page: moves one renter photo to the other home page section. */
export async function setRentalPhotoSection(id: string, section: RentalPhotoSection): Promise<RentalPhoto> {
  await requireStaff();
  const { data, error } = await db().from("rental_photos").update({ section }).eq("id", id).select("*").maybeSingle();
  if (error) throw toApiError(error);
  // Row-level security hides the row from a role without the Website editor page.
  if (!data) throw new ApiError("You are not allowed to do this", 403, "forbidden");
  return toPhoto(data as RentalPhotoRow);
}

/** Staff with the Website editor page: changes what one renter photo is described as. Empty uses the built-in description. */
export async function setRentalPhotoCaption(id: string, caption: string): Promise<RentalPhoto> {
  await requireStaff();
  const trimmed = caption.trim();
  if (trimmed.length > MAX_RENTAL_CAPTION_LENGTH) throw new ApiError("The description is too long", 400, "invalid_input");
  const { data, error } = await db().from("rental_photos").update({ caption: trimmed }).eq("id", id).select("*").maybeSingle();
  if (error) throw toApiError(error);
  // Row-level security hides the row from a role without the Website editor page.
  if (!data) throw new ApiError("You are not allowed to do this", 403, "forbidden");
  return toPhoto(data as RentalPhotoRow);
}

/** Removes a photo file. Best effort: a leftover file only takes up space. */
async function deletePhotoFile(path: string) {
  const { error } = await db().storage.from(SITE_IMAGES_BUCKET).remove([path]);
  if (error) console.warn("Could not delete the renter photo", { path, error });
}

/** Staff with the Website editor page: deletes a renter photo (and its file) for good. */
export async function deleteRentalPhoto(id: string): Promise<void> {
  await requireStaff();
  const { data, error } = await db().from("rental_photos").delete().eq("id", id).select("photo_path").maybeSingle();
  if (error) throw toApiError(error);
  // Row-level security hides the row from a role without the Website editor page.
  if (!data) throw new ApiError("You are not allowed to do this", 403, "forbidden");
  await deletePhotoFile((data as Pick<RentalPhotoRow, "photo_path">).photo_path);
}
