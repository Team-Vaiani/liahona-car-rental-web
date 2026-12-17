import { unstable_cache } from "next/cache";
import { builtInTrips } from "@/content/tours";
import { tripToTour, type TripInput } from "@/lib/trips";
import type { Tour } from "@/types";
import { toTrip, type TripRow } from "./rows";
import { db, isSupabaseConfigured, SITE_IMAGES_BUCKET } from "./supabase";

/**
 * SERVER ONLY. The transfer routes and tour packages on the Tours & Transfers pages, in the page's order,
 * from the trips staff edit on Admin → Website editor → Tours & transfers (src/api/trips.ts). Kept for up to
 * an hour so pages stay fast and can be built ahead; saving in the editor refreshes it at once
 * (/api/site-content/revalidate). Without a Supabase connection, or until the database has the trips table,
 * the website shows the built-in trips (src/content/tours.ts).
 */

export const TRIPS_TAG = "trips";

const loadRows = unstable_cache(
  async () => {
    const { data, error } = await db().from("trips").select("*").eq("published", true).order("sort_order").order("name");
    if (error) throw new Error(`Could not load the trips: ${error.message}`);
    return (data ?? []) as TripRow[];
  },
  [TRIPS_TAG],
  { tags: [TRIPS_TAG], revalidate: 3600 },
);

/** The public link to an uploaded trip photo. */
function photoUrl(path: string): string {
  return db().storage.from(SITE_IMAGES_BUCKET).getPublicUrl(path).data.publicUrl;
}

async function publishedTrips(): Promise<TripInput[]> {
  if (!isSupabaseConfigured()) return builtInTrips;
  try {
    return (await loadRows()).map(toTrip);
  } catch (error) {
    console.error(error);
    return builtInTrips;
  }
}

export async function listTours(): Promise<Tour[]> {
  const trips = await publishedTrips();
  return trips.map((trip) => tripToTour(trip, photoUrl));
}

export async function getTourBySlug(slug: string): Promise<Tour | null> {
  return (await listTours()).find((tour) => tour.slug === slug) ?? null;
}
