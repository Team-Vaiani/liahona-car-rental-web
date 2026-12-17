import { cleanVehicle, vehicleInputSchema, type VehicleInput, type VehiclePhoto } from "@/lib/vehicles";
import type { Vehicle } from "@/types";
import { requireStaff } from "./auth";
import { ApiError, toApiError, unwrap } from "./client";
import { toVehicle, type VehicleRow } from "./rows";
import { db, SITE_IMAGES_BUCKET } from "./supabase";
import { listVehicleTags, withTags } from "./vehicle-tags";

/**
 * The Website editor's side of the vehicle types (Admin → Website editor → Vehicles): list them, add or change
 * one, change their order, delete one, and upload their photos. The public catalog reads them through
 * ./vehicles.ts.
 */

/** The largest file the site-images bucket takes (…_site_content.sql). Larger photos are scaled down first. */
export const MAX_VEHICLE_PHOTO_BYTES = 5 * 1024 * 1024;

const EXTENSIONS: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

/** Where the bucket's public links start, so an uploaded photo's file can be found from its link. */
const PUBLIC_PREFIX = `/storage/v1/object/public/${SITE_IMAGES_BUCKET}/`;

/** The bucket path of a photo uploaded here, or null for a photo shipped with the website. */
function uploadedPath(src: string | null): string | null {
  if (!src) return null;
  const at = src.indexOf(PUBLIC_PREFIX);
  if (at === -1) return null;
  const path = decodeURIComponent(src.slice(at + PUBLIC_PREFIX.length));
  return path.startsWith("vehicles/") ? path : null;
}

const uploadedPaths = (images: { src: string | null }[]) =>
  images.map((image) => uploadedPath(image.src)).filter((path): path is string => path !== null);

/** A car as the vehicles table takes it. Whether it is featured is set in its own tab (setFeaturedVehicles). */
const toRow = (vehicle: VehicleInput) => ({
  slug: vehicle.slug,
  name: vehicle.name,
  category: vehicle.category,
  examples: vehicle.examples,
  seats: vehicle.seats,
  price_per_day: vehicle.pricePerDay,
  status: vehicle.status,
  description: vehicle.description,
  details: vehicle.details,
  images: vehicle.images,
  tag_ids: vehicle.tagIds,
});

/** Refreshes the public pages built ahead (each vehicle's page), so they show the change straight away. */
async function refreshWebsite() {
  const response = await fetch("/api/site-content/revalidate", { method: "POST" });
  if (!response.ok) throw new ApiError("Saved, but the website could not be refreshed. It updates within an hour.", response.status, "unknown");
}

/** Every vehicle type, including inactive ones, in the catalog's order. */
export async function listAdminVehicles(): Promise<Vehicle[]> {
  await requireStaff();
  const [result, tags] = await Promise.all([db().from("vehicles").select("*").order("sort_order").order("name"), listVehicleTags()]);
  return withTags((unwrap(result) as VehicleRow[]).map((row) => toVehicle(row)), tags);
}

/**
 * Adds a vehicle type (`id` null; it goes at the end of the catalog) or saves the changes to one. Uploaded
 * photos the save no longer uses are removed.
 */
export async function saveVehicle(id: string | null, input: VehicleInput, before: VehicleInput | null): Promise<Vehicle> {
  await requireStaff();
  const parsed = vehicleInputSchema.safeParse(cleanVehicle(input));
  if (!parsed.success) throw new ApiError("Some fields are not filled in correctly", 400, "invalid_input");
  const values = toRow(parsed.data);

  let result;
  if (id) {
    result = await db().from("vehicles").update(values).eq("id", id).select("*").maybeSingle();
  } else {
    const last = unwrap(await db().from("vehicles").select("sort_order").order("sort_order", { ascending: false }).limit(1)) as {
      sort_order: number;
    }[];
    result = await db()
      .from("vehicles")
      .insert({ ...values, sort_order: (last[0]?.sort_order ?? 0) + 1 })
      .select("*")
      .maybeSingle();
  }
  if (result.error?.code === "23505") throw new ApiError("Another vehicle already has this web address", 409, "duplicate_slug");
  if (result.error) throw toApiError(result.error);
  // Row-level security quietly changes nothing for a role without the page.
  if (!result.data) throw new ApiError("You are not allowed to do this", 403, "forbidden");

  if (before) {
    const kept = new Set(uploadedPaths(parsed.data.images));
    await removePhotos(uploadedPaths(before.images).filter((path) => !kept.has(path)));
  }
  await refreshWebsite();
  return withTags([toVehicle(result.data as VehicleRow)], await listVehicleTags())[0];
}

/** Puts the vehicle types in this order on the website. */
export async function reorderVehicles(ids: string[]): Promise<void> {
  await requireStaff();
  const results = await Promise.all(
    ids.map((id, index) => db().from("vehicles").update({ sort_order: index + 1 }).eq("id", id).select("id")),
  );
  const failed = results.find((result) => result.error);
  if (failed?.error) throw toApiError(failed.error);
  if (results.some((result) => !result.data?.length)) throw new ApiError("You are not allowed to do this", 403, "forbidden");
  await refreshWebsite();
}

/**
 * Features exactly these cars on the home page, in this order (the first is the large card), and no others.
 * Needs "Manage featured vehicles" (checked by set_featured_vehicles in …_featured_vehicles.sql).
 */
export async function setFeaturedVehicles(ids: string[]): Promise<void> {
  await requireStaff();
  const { error } = await db().rpc("set_featured_vehicles", { vehicle_ids: ids });
  if (error) throw toApiError(error);
  await refreshWebsite();
}

/**
 * Deletes a vehicle type (and its uploaded photos) for good. A type that has bookings cannot go, since the
 * bookings point at it: staff set it to "Inactive" instead (code "in_use").
 */
export async function deleteVehicle(id: string): Promise<void> {
  await requireStaff();
  const { data, error } = await db().from("vehicles").delete().eq("id", id).select("*").maybeSingle();
  if (error?.code === "23503") throw new ApiError("This vehicle has bookings", 409, "in_use");
  if (error) throw toApiError(error);
  if (!data) throw new ApiError("You are not allowed to do this", 403, "forbidden");
  await removePhotos(uploadedPaths((data as VehicleRow).images));
  await refreshWebsite();
}

/** Uploads a vehicle photo (as picked, or scaled down first when it was over the bucket's limit). */
export async function uploadVehiclePhoto(photo: Blob, size: { width: number; height: number }, ratio: VehiclePhoto["ratio"]): Promise<VehiclePhoto> {
  await requireStaff();
  const extension = EXTENSIONS[photo.type];
  if (!extension) throw new ApiError("Please choose a JPG, PNG or WebP photo", 400, "invalid_input");
  const path = `vehicles/${crypto.randomUUID()}.${extension}`;
  const { error } = await db().storage.from(SITE_IMAGES_BUCKET).upload(path, photo, { contentType: photo.type, upsert: false });
  if (error) throw new ApiError(`Could not upload the photo: ${error.message}`, 500, "unknown");
  const src = db().storage.from(SITE_IMAGES_BUCKET).getPublicUrl(path).data.publicUrl;
  return { src, alt: "", label: "Vehicle photo", ratio, original: true, width: size.width, height: size.height };
}

/** Removes uploaded vehicle photos no longer used. Best effort: a leftover file harms nothing. */
async function removePhotos(paths: string[]): Promise<void> {
  if (paths.length === 0) return;
  const { error } = await db().storage.from(SITE_IMAGES_BUCKET).remove(paths);
  if (error) console.warn("Could not remove old vehicle photos", { paths, error });
}
