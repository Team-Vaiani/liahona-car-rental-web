import { fallbackTours } from "@/content/tours";
import { SLUG_PATTERN, slugify } from "@/lib/slug";
import { cleanTour, tourInputSchema, type TourInput } from "@/lib/tours";
import type { Tour, TourPhoto, TourStop } from "@/types";
import { requireStaff } from "./auth";
import { ApiError, toApiError, unwrap } from "./client";
import { removeSitePhotos, uploadedPaths } from "./site-content";
import { db, isSupabaseConfigured } from "./supabase";

/**
 * The tours on the Tours page. They are rows of the trips table (kind "tours"; …_trips.sql, …_liahona_tours.sql):
 * `tagline` is the line under the name, `price` 0 means "ask us", the first of `photos` is the card photo and
 * `itinerary` holds the places to visit. Visitors read only the published ones.
 */

interface TourRow {
  id: string;
  slug: string;
  name: string;
  tagline: string;
  price: number;
  unit: string;
  photos: TourPhoto[];
  itinerary: TourStop[];
  published: boolean;
}

const COLUMNS = "id, slug, name, tagline, price, unit, photos, itinerary, published";

const toTour = (row: TourRow): Tour => ({
  id: row.id,
  slug: row.slug,
  name: row.name,
  description: row.tagline,
  price: row.price > 0 ? row.price : null,
  priceUnit: row.unit,
  photo: row.photos[0] ?? null,
  stops: row.itinerary.map((stop) => ({ name: stop.name, photo: stop.photo ?? null })),
  published: row.published,
});

const toRow = (tour: TourInput) => ({
  name: tour.name,
  tagline: tour.description,
  price: tour.price ?? 0,
  unit: tour.priceUnit,
  photos: tour.photo ? [tour.photo] : [],
  itinerary: tour.stops,
  published: tour.published,
});

/** The tours shown on the website, in order. Without a Supabase connection, the built-in list. */
export async function listTours(): Promise<Tour[]> {
  if (!isSupabaseConfigured()) return fallbackTours;
  // Signed-in staff may read hidden tours too, so the filter repeats what visitors' access already allows.
  const rows = unwrap(
    await db().from("trips").select(COLUMNS).eq("kind", "tours").eq("published", true).order("sort_order").order("name"),
  ) as TourRow[];
  // A Vercel preview reads the live database, which gets …_liahona_tours.sql only when the pull request is merged.
  if (rows.length === 0 && process.env.VERCEL_ENV === "preview") return fallbackTours;
  return rows.map(toTour);
}

/** The name of a tour shown on the website, or null (for the contact form's message). */
export async function getTourName(slug: string): Promise<string | null> {
  if (!SLUG_PATTERN.test(slug)) return null;
  if (!isSupabaseConfigured()) return fallbackTours.find((tour) => tour.slug === slug)?.name ?? null;
  const { data, error } = await db().from("trips").select("name").eq("kind", "tours").eq("published", true).eq("slug", slug).maybeSingle();
  // Only the message's wording depends on it: the contact form works without.
  if (error) console.error("Could not load the tour for the contact form", error);
  return (data as { name: string } | null)?.name ?? null;
}

/** Refreshes the Tours page, so it shows the change straight away. */
async function refreshWebsite() {
  const response = await fetch("/api/site-content/revalidate", { method: "POST" });
  if (!response.ok) throw new ApiError("Saved, but the website could not be refreshed. It updates within a minute.", response.status, "unknown");
}

/** Staff with "Manage tours": every tour, hidden ones too, in order. */
export async function listAdminTours(): Promise<Tour[]> {
  await requireStaff();
  const rows = unwrap(await db().from("trips").select(COLUMNS).eq("kind", "tours").order("sort_order").order("name")) as TourRow[];
  return rows.map(toTour);
}

/**
 * Adds a tour (`id` null; it goes at the end) or saves the changes to one. Uploaded photos the save no longer
 * uses are removed. A tour keeps its web address part when it is renamed, so links to it still work.
 */
export async function saveTour(id: string | null, input: TourInput, before: TourInput | null): Promise<Tour> {
  await requireStaff();
  const parsed = tourInputSchema.safeParse(cleanTour(input));
  if (!parsed.success) throw new ApiError("Some fields are not filled in correctly", 400, "invalid_input");
  const values = toRow(parsed.data);

  let result;
  if (id) {
    result = await db().from("trips").update(values).eq("id", id).select(COLUMNS).maybeSingle();
  } else {
    const last = unwrap(await db().from("trips").select("sort_order").order("sort_order", { ascending: false }).limit(1)) as {
      sort_order: number;
    }[];
    const slug = slugify(parsed.data.name).slice(0, 80).replace(/-+$/, "") || `tour-${crypto.randomUUID().slice(0, 8)}`;
    result = await db()
      .from("trips")
      .insert({ ...values, slug, kind: "tours", sort_order: (last[0]?.sort_order ?? 0) + 10 })
      .select(COLUMNS)
      .maybeSingle();
  }
  if (result.error?.code === "23505") throw new ApiError("Another tour already has this name", 409, "duplicate_slug");
  if (result.error) throw toApiError(result.error);
  // Row-level security quietly changes nothing for a role without the permission.
  if (!result.data) throw new ApiError("You are not allowed to do this", 403, "forbidden");

  if (before) {
    const kept = new Set(uploadedPaths(parsed.data));
    await removeSitePhotos(uploadedPaths(before).filter((path) => !kept.has(path)));
  }
  await refreshWebsite();
  return toTour(result.data as TourRow);
}

/** Staff with "Manage tours": puts the tours in this order on the website. */
export async function reorderTours(ids: string[]): Promise<void> {
  await requireStaff();
  const results = await Promise.all(
    ids.map((id, index) => db().from("trips").update({ sort_order: (index + 1) * 10 }).eq("id", id).select("id")),
  );
  const failed = results.find((result) => result.error);
  if (failed?.error) throw toApiError(failed.error);
  if (results.some((result) => !result.data?.length)) throw new ApiError("You are not allowed to do this", 403, "forbidden");
  await refreshWebsite();
}

/** Staff with "Manage tours": deletes a tour (and its uploaded photos) for good. */
export async function deleteTour(id: string): Promise<void> {
  await requireStaff();
  const { data, error } = await db().from("trips").delete().eq("id", id).select("photos, itinerary").maybeSingle();
  if (error) throw toApiError(error);
  if (!data) throw new ApiError("You are not allowed to do this", 403, "forbidden");
  await removeSitePhotos(uploadedPaths(data));
  await refreshWebsite();
}
