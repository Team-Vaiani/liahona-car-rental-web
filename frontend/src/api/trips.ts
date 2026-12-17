import { tripInputSchema, type Trip, type TripInput, type TripPhoto } from "@/lib/trips";
import { requireStaff } from "./auth";
import { ApiError, toApiError, unwrap } from "./client";
import { uploadedPaths } from "./site-content";
import { fromTripInput, toTrip, type TripRow } from "./rows";
import { db, SITE_IMAGES_BUCKET } from "./supabase";

/**
 * The Website editor's side of the Tours & Transfers trips (src/lib/trips.ts): list them, save one, show or
 * hide it, change their order, delete one, and upload their photos. The public pages read them through
 * ./tours.ts instead, which keeps a copy until a change here refreshes it.
 */

/** The largest file the site-images bucket takes (…_site_content.sql). Larger photos are scaled down first. */
export const MAX_TRIP_PHOTO_BYTES = 5 * 1024 * 1024;

const EXTENSIONS: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

/** The public link to an uploaded trip photo. */
export function tripPhotoUrl(path: string): string {
  return db().storage.from(SITE_IMAGES_BUCKET).getPublicUrl(path).data.publicUrl;
}

/** Where a trip photo is shown from, for the editor's previews. */
export function tripPhotoSrc(photo: TripPhoto): string {
  return photo.file.kind === "static" ? photo.file.src : tripPhotoUrl(photo.file.path);
}

/** Asks the server to refresh the public pages straight away (otherwise they show the old trips for up to an hour). */
async function refreshWebsite() {
  const response = await fetch("/api/site-content/revalidate", { method: "POST" });
  if (!response.ok) throw new ApiError("Saved, but the website could not be refreshed. It updates within an hour.", response.status, "unknown");
}

/** Staff with the Website editor page: every trip, shown or not, in the website's order. */
export async function listTrips(): Promise<Trip[]> {
  await requireStaff();
  const rows = unwrap(await db().from("trips").select("*").order("sort_order").order("name")) as TripRow[];
  return rows.map(toTrip);
}

/**
 * Staff with the Website editor page: adds a trip (`id` null; it goes at the end of its list) or saves the
 * changes to one. Uploaded photos the save no longer uses are removed.
 */
export async function saveTrip(id: string | null, input: TripInput, before: TripInput | null): Promise<Trip> {
  await requireStaff();
  const parsed = tripInputSchema.safeParse(input);
  if (!parsed.success) throw new ApiError("Some fields are not filled in correctly", 400, "invalid_input");
  const values = fromTripInput(parsed.data);

  let result;
  if (id) {
    result = await db().from("trips").update(values).eq("id", id).select("*").maybeSingle();
  } else {
    const last = unwrap(await db().from("trips").select("sort_order").order("sort_order", { ascending: false }).limit(1)) as {
      sort_order: number;
    }[];
    result = await db()
      .from("trips")
      .insert({ ...values, sort_order: (last[0]?.sort_order ?? 0) + 10 })
      .select("*")
      .maybeSingle();
  }
  if (result.error?.code === "23505") throw new ApiError("Another trip already has this web address", 409, "duplicate_slug");
  if (result.error) throw toApiError(result.error);
  // Row-level security quietly changes nothing for a role without the page.
  if (!result.data) throw new ApiError("You are not allowed to do this", 403, "forbidden");

  if (before) {
    const kept = new Set(uploadedPaths(parsed.data));
    await removeTripPhotos(uploadedPaths(before).filter((path) => !kept.has(path)));
  }
  await refreshWebsite();
  return toTrip(result.data as TripRow);
}

/** Staff with the Website editor page: show or hide one trip on the website. */
export async function setTripPublished(id: string, published: boolean): Promise<Trip> {
  await requireStaff();
  const row = unwrap(await db().from("trips").update({ published }).eq("id", id).select("*").single()) as TripRow;
  await refreshWebsite();
  return toTrip(row);
}

/** Staff with the Website editor page: puts the trips in this order (each list on the page keeps it). */
export async function reorderTrips(ids: string[]): Promise<void> {
  await requireStaff();
  const results = await Promise.all(
    ids.map((id, index) => db().from("trips").update({ sort_order: (index + 1) * 10 }).eq("id", id).select("id")),
  );
  const failed = results.find((result) => result.error);
  if (failed?.error) throw toApiError(failed.error);
  if (results.some((result) => !result.data?.length)) throw new ApiError("You are not allowed to do this", 403, "forbidden");
  await refreshWebsite();
}

/** Staff with the Website editor page: deletes a trip (and its uploaded photos) for good. */
export async function deleteTrip(id: string): Promise<void> {
  await requireStaff();
  const { data, error } = await db().from("trips").delete().eq("id", id).select("*").maybeSingle();
  if (error) throw toApiError(error);
  // Row-level security hides the row from a role without the Website editor page.
  if (!data) throw new ApiError("You are not allowed to do this", 403, "forbidden");
  await removeTripPhotos(uploadedPaths(toTrip(data as TripRow)));
  await refreshWebsite();
}

/**
 * Staff with the Website editor page: uploads a trip photo (as picked, or scaled down when it was over the
 * bucket's limit) with its pixel size. It shows on the website once the trip is saved.
 */
export async function uploadTripPhoto(photo: Blob, size: { width: number; height: number }): Promise<TripPhoto> {
  await requireStaff();
  const extension = EXTENSIONS[photo.type];
  if (!extension) throw new ApiError("Please choose a JPG, PNG or WebP photo", 400, "invalid_input");
  const path = `trips/${crypto.randomUUID()}.${extension}`;
  const { error } = await db().storage.from(SITE_IMAGES_BUCKET).upload(path, photo, { contentType: photo.type, upsert: false });
  if (error) throw new ApiError(`Could not upload the photo: ${error.message}`, 500, "unknown");
  return { file: { kind: "upload", path }, alt: "", width: size.width, height: size.height, focus: "" };
}

/** Removes uploaded trip photos no longer used. Best effort: a leftover file harms nothing. */
export async function removeTripPhotos(paths: string[]): Promise<void> {
  if (paths.length === 0) return;
  const { error } = await db().storage.from(SITE_IMAGES_BUCKET).remove(paths);
  if (error) console.warn("Could not remove old trip photos", { paths, error });
}
