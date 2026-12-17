import { tagsOf, vehicleTagInputSchema, type VehicleTagInput } from "@/lib/vehicle-tags";
import type { Vehicle, VehicleTag } from "@/types";
import { requireStaff } from "./auth";
import { ApiError, toApiError, unwrap } from "./client";
import { toVehicleTag, type VehicleTagRow } from "./rows";
import { db, isSupabaseConfigured } from "./supabase";

/**
 * Vehicle tags ("⚙️ Automatic", "⛽ Diesel"): read by the vehicle cards and pages, and changed in Admin →
 * Website editor → Vehicles → Tags. Each car lists its tags in vehicles.tag_ids (saved with the car, in
 * ./vehicle-editor.ts).
 */

/**
 * Every tag, in the order cars show them. Without a Supabase connection, or before …_vehicle_tags.sql is
 * applied, there are none, and the website shows the cars without tags rather than failing.
 */
export async function listVehicleTags(): Promise<VehicleTag[]> {
  if (!isSupabaseConfigured()) return [];
  const { data, error } = await db().from("vehicle_tags").select("*").order("sort_order").order("label");
  if (error) {
    console.warn("Could not load the vehicle tags", error);
    return [];
  }
  return (data as VehicleTagRow[]).map(toVehicleTag);
}

/** The vehicles with their tags filled in, in the tags' own order. */
export function withTags(vehicles: Vehicle[], tags: VehicleTag[]): Vehicle[] {
  return vehicles.map((vehicle) => ({ ...vehicle, tags: tagsOf(vehicle.tagIds, tags) }));
}

const duplicate = () => new ApiError("Another tag already has this name", 409, "duplicate_tag");

/** Adds a tag (`id` null; it goes after the others) or saves the changes to one. */
export async function saveVehicleTag(id: string | null, input: VehicleTagInput): Promise<VehicleTag> {
  await requireStaff();
  const parsed = vehicleTagInputSchema.safeParse(input);
  if (!parsed.success) throw new ApiError("Some fields are not filled in correctly", 400, "invalid_input");
  const values = { label: parsed.data.label, symbol: parsed.data.symbol, color: parsed.data.color };

  let result;
  if (id) {
    result = await db().from("vehicle_tags").update(values).eq("id", id).select("*").maybeSingle();
  } else {
    const last = unwrap(
      await db().from("vehicle_tags").select("sort_order").order("sort_order", { ascending: false }).limit(1),
    ) as { sort_order: number }[];
    result = await db()
      .from("vehicle_tags")
      .insert({ ...values, sort_order: (last[0]?.sort_order ?? 0) + 1 })
      .select("*")
      .maybeSingle();
  }
  if (result.error?.code === "23505") throw duplicate();
  if (result.error) throw toApiError(result.error);
  // Row-level security quietly changes nothing for a role without "Manage vehicles".
  if (!result.data) throw new ApiError("You are not allowed to do this", 403, "forbidden");
  await refreshWebsite();
  return toVehicleTag(result.data as VehicleTagRow);
}

/** Puts the tags in this order, on every car. */
export async function reorderVehicleTags(ids: string[]): Promise<void> {
  await requireStaff();
  const results = await Promise.all(
    ids.map((id, index) => db().from("vehicle_tags").update({ sort_order: index + 1 }).eq("id", id).select("id")),
  );
  const failed = results.find((result) => result.error);
  if (failed?.error) throw toApiError(failed.error);
  if (results.some((result) => !result.data?.length)) throw new ApiError("You are not allowed to do this", 403, "forbidden");
  await refreshWebsite();
}

/** Deletes a tag for good. The database takes it off every car that had it. */
export async function deleteVehicleTag(id: string): Promise<void> {
  await requireStaff();
  const { data, error } = await db().from("vehicle_tags").delete().eq("id", id).select("id").maybeSingle();
  if (error) throw toApiError(error);
  if (!data) throw new ApiError("You are not allowed to do this", 403, "forbidden");
  await refreshWebsite();
}

/** Refreshes the vehicle pages built ahead, so they show the change straight away. */
async function refreshWebsite() {
  const response = await fetch("/api/site-content/revalidate", { method: "POST" });
  if (!response.ok) throw new ApiError("Saved, but the website could not be refreshed. It updates within an hour.", response.status, "unknown");
}
