import { searchVehicleList, type VehicleFilters } from "@/lib/vehicle-filters";
import { fallbackVehicles } from "@/content/vehicles";
import type { Paginated, Vehicle } from "@/types";
import { toApiError, unwrap } from "./client";
import { toVehicle, type VehicleRow } from "./rows";
import { db, isSupabaseConfigured } from "./supabase";
import { listVehicleTags, withTags } from "./vehicle-tags";

/**
 * The vehicle catalog, one entry per car. Visitors only ever see cars that are not "inactive" (the database's
 * row-level security hides those); staff see them all, which is why the filters below repeat it.
 * Without a Supabase connection the site shows the built-in catalog (src/content/vehicles.ts) instead.
 */

async function listAll(): Promise<Vehicle[]> {
  if (!isSupabaseConfigured()) return fallbackVehicles;
  const [result, tags] = await Promise.all([db().from("vehicles").select("*").order("sort_order"), listVehicleTags()]);
  return withTags((unwrap(result) as VehicleRow[]).map((row) => toVehicle(row)), tags);
}

/** All vehicles that can be shown to the public (everything except "inactive"). */
export async function listVehicles(): Promise<Vehicle[]> {
  return (await listAll()).filter((v) => v.status !== "inactive");
}

export async function searchVehicles(filters: VehicleFilters): Promise<Paginated<Vehicle>> {
  return searchVehicleList(await listAll(), filters);
}

/** The home page's picks, in the order chosen in Website editor → Featured Vehicles (the first is the large card). */
export async function listFeaturedVehicles(): Promise<Vehicle[]> {
  return sortFeatured((await listVehicles()).filter((v) => v.featured));
}

/**
 * Featured cars by their chosen place. Cars without one (0: the built-in catalog, or before
 * …_featured_vehicles.sql is applied) follow, in the catalog's order.
 */
export function sortFeatured(vehicles: Vehicle[]): Vehicle[] {
  const place = (v: Vehicle) => (v.featuredPosition > 0 ? v.featuredPosition : Number.MAX_SAFE_INTEGER);
  return [...vehicles].sort((a, b) => place(a) - place(b));
}

export async function getVehicleBySlug(slug: string): Promise<Vehicle | null> {
  if (!isSupabaseConfigured()) return fallbackVehicles.find((v) => v.slug === slug && v.status !== "inactive") ?? null;
  const [{ data, error }, tags] = await Promise.all([
    db().from("vehicles").select("*").eq("slug", slug).neq("status", "inactive").maybeSingle(),
    listVehicleTags(),
  ]);
  if (error) throw toApiError(error);
  return data ? withTags([toVehicle(data as VehicleRow)], tags)[0] : null;
}
