import { z } from "zod";
import type { ImageAsset, ImageRatio } from "@/assets/config";
import { content } from "@/content";
import type { Tour, TourKind } from "@/types";

/**
 * The Tours & Transfers trips staff change on Admin → Website editor → Tours & transfers, saved in the
 * database (trips, backend/supabase/migrations/…_trips.sql). Each trip holds everything its own page
 * (/special-offers/<slug>) shows. A part left empty is not shown, since the pages show only the owner's
 * own details.
 *
 * Until the database has the table (or without a Supabase connection) the website shows the built-in trips
 * (src/content/tours.ts), which are also what the table starts with.
 */

export const TOUR_KINDS = ["transfers", "tours", "hire"] as const satisfies readonly TourKind[];

/** Which list on the Tours & Transfers page a trip sits in: the van with driver is listed with the tours. */
export function listOf(kind: TourKind): "transfers" | "tours" {
  return kind === "transfers" ? "transfers" : "tours";
}

/** A web address part: lower-case letters and digits in words joined by hyphens. */
export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** A trip's name as a web address part, e.g. "City Tour + Garin Farm" → "city-tour-garin-farm". */
export function slugify(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** Where a photo is: a file shipped with the website (/public), or an upload in the site-images bucket. */
const photoFileSchema = z.union([
  z.object({ kind: z.literal("static"), src: z.string().startsWith("/") }),
  z.object({ kind: z.literal("upload"), path: z.string().min(1) }),
]);

export const tripPhotoSchema = z.object({
  file: photoFileSchema,
  /** What the photo shows, read out by screen readers. */
  alt: z.string(),
  /** The file's pixel size, so its frame can take the photo's own shape before it loads. */
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  /** Which part of the photo a short tile keeps in view, as a CSS object-position ("50% 22%"); the centre when empty. */
  focus: z.string().max(40).default(""),
});
export type TripPhoto = z.infer<typeof tripPhotoSchema>;

const sectionSchema = z.object({
  title: z.string().default(""),
  body: z.array(z.string()).default([]),
  list: z.array(z.object({ title: z.string(), body: z.string() })).default([]),
  bullets: z.array(z.string()).default([]),
  after: z.array(z.string()).default([]),
});
export type TripSection = z.infer<typeof sectionSchema>;

/** Everything about a trip that staff change. */
export const tripInputSchema = z.object({
  slug: z.string().regex(SLUG_PATTERN).max(80),
  kind: z.enum(TOUR_KINDS),
  name: z.string().trim().min(1).max(120),
  /** Whole pesos, for the whole van (per trip, or per day). */
  price: z.number().int().min(0).max(10_000_000),
  /** What the price is for, e.g. "per van" or "per day". */
  unit: z.string().max(40),
  /** Who it carries, e.g. "Up to 15 passengers", or a day's hire terms in a line (home page teaser). */
  capacity: z.string().max(120),
  /** The rows under the price on its page. */
  facts: z.array(z.object({ label: z.string(), value: z.string() })).default([]),
  tagline: z.string().default(""),
  intro: z.string().default(""),
  /** Formatted text (HTML from the Website editor) at the top of the write-up; cleaned again before it is shown. */
  description: z.string().default(""),
  sections: z.array(sectionSchema).default([]),
  highlights: z.array(z.object({ title: z.string(), body: z.string() })).default([]),
  itinerary: z.array(z.object({ time: z.string().default(""), title: z.string(), detail: z.string().default("") })).default([]),
  inclusions: z.array(z.string()).default([]),
  /** The heading and paragraphs of the "Ask about this trip" banner at the foot of its page. */
  closing: z.object({ title: z.string(), body: z.array(z.string()).default([]) }).nullable().default(null),
  /** In order; the first is the card photo (the tile behind the trip's name on the lists, and the page's main photo). */
  photos: z.array(tripPhotoSchema).default([]),
  /** The route map, shown whole at the end of the write-up section at this index. */
  map: z.object({ photo: tripPhotoSchema, section: z.number().int().min(0) }).nullable().default(null),
  published: z.boolean().default(true),
});
export type TripInput = z.infer<typeof tripInputSchema>;

/** A saved trip. */
export interface Trip extends TripInput {
  id: string;
  /** The order within its list on the Tours & Transfers page (smallest first). */
  sortOrder: number;
}

/** A new, empty trip of a kind, as the editor starts it. */
export function emptyTrip(kind: TourKind): TripInput {
  const d = content.tourDetail;
  return {
    slug: "",
    kind,
    name: "",
    price: 0,
    unit: kind === "hire" ? "per day" : d.perVan,
    capacity: kind === "hire" ? "" : "Up to 15 passengers",
    facts: kind === "hire" ? [] : [{ label: d.capacity, value: "Up to 15 passengers" }],
    tagline: "",
    intro: "",
    description: "",
    sections: [],
    highlights: [],
    itinerary: [],
    inclusions: [],
    closing: null,
    photos: [],
    map: null,
    published: false,
  };
}

/** A photo's shape from its size: a long banner (a collage) is "wide". */
export function ratioOf(width: number, height: number): ImageRatio {
  const ratio = width / height;
  if (ratio >= 2.2) return "wide";
  if (ratio >= 1.6) return "video";
  if (ratio >= 1.2) return "photo";
  return "square";
}

/** A photo as the website shows it. `urlOf` gives the public link to an upload. */
export function photoAsset(photo: TripPhoto, urlOf: (path: string) => string, label: string): ImageAsset {
  return {
    src: photo.file.kind === "static" ? photo.file.src : urlOf(photo.file.path),
    // Without a description, the trip's name.
    alt: photo.alt || label,
    label,
    ratio: ratioOf(photo.width, photo.height),
    // The owner's own photos, served exactly as sent.
    original: true,
    width: photo.width,
    height: photo.height,
    ...(photo.focus ? { focus: photo.focus } : {}),
  };
}

const nonEmpty = (items: string[]) => items.map((item) => item.trim()).filter(Boolean);

/** A trip as its page shows it: only the parts that have something in them. */
export function tripToTour(trip: TripInput, urlOf: (path: string) => string): Tour {
  const sections = trip.sections.map((section) => ({
    ...(section.title.trim() ? { title: section.title.trim() } : {}),
    body: nonEmpty(section.body),
    ...(section.list.length ? { list: section.list } : {}),
    ...(nonEmpty(section.bullets).length ? { bullets: nonEmpty(section.bullets) } : {}),
    ...(nonEmpty(section.after).length ? { after: nonEmpty(section.after) } : {}),
  }));
  const itinerary = trip.itinerary.map((stop) => ({
    ...(stop.time.trim() ? { time: stop.time.trim() } : {}),
    title: stop.title,
    ...(stop.detail.trim() ? { detail: stop.detail.trim() } : {}),
  }));
  const inclusions = nonEmpty(trip.inclusions);
  const closingBody = trip.closing ? nonEmpty(trip.closing.body) : [];
  const map = trip.map && trip.map.section < trip.sections.length ? trip.map : null;

  return {
    slug: trip.slug,
    kind: trip.kind,
    name: trip.name,
    price: trip.price,
    unit: trip.unit,
    capacity: trip.capacity,
    facts: trip.facts.filter((fact) => fact.label.trim() && fact.value.trim()),
    ...(trip.tagline.trim() ? { tagline: trip.tagline.trim() } : {}),
    ...(trip.intro.trim() ? { intro: trip.intro.trim() } : {}),
    ...(trip.description.replace(/<[^>]*>/g, "").trim() ? { description: trip.description } : {}),
    ...(sections.length ? { sections } : {}),
    highlights: trip.highlights.filter((item) => item.title.trim()),
    ...(itinerary.length ? { itinerary } : {}),
    ...(inclusions.length ? { inclusions } : {}),
    ...(trip.closing && (trip.closing.title.trim() || closingBody.length)
      ? { closing: { title: trip.closing.title.trim() || content.tourDetail.askTitle, ...(closingBody.length ? { body: closingBody } : {}) } }
      : {}),
    images: trip.photos.map((photo) => photoAsset(photo, urlOf, trip.name)),
    ...(map ? { map: { image: photoAsset(map.photo, urlOf, trip.name), section: map.section } } : {}),
  };
}

/** The trip as it is saved: texts trimmed, and empty paragraphs, lines, rows and points left out. */
export function cleanTrip(trip: TripInput): TripInput {
  const lines = (items: string[]) => nonEmpty(items);
  const pairs = <T extends { title: string; body: string }>(items: T[]) =>
    items.map((item) => ({ ...item, title: item.title.trim(), body: item.body.trim() })).filter((item) => item.title || item.body);
  const sections = trip.sections.map((section) => ({
    title: section.title.trim(),
    body: lines(section.body),
    list: pairs(section.list),
    bullets: lines(section.bullets),
    after: lines(section.after),
  }));
  const closingTitle = trip.closing?.title.trim() ?? "";
  const closingBody = trip.closing ? lines(trip.closing.body) : [];
  return {
    ...trip,
    name: trip.name.trim(),
    unit: trip.unit.trim(),
    capacity: trip.capacity.trim(),
    facts: trip.facts
      .map((fact) => ({ label: fact.label.trim(), value: fact.value.trim() }))
      .filter((fact) => fact.label || fact.value),
    tagline: trip.tagline.trim(),
    intro: trip.intro.trim(),
    description: trip.description.replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").trim() ? trip.description : "",
    sections,
    highlights: pairs(trip.highlights),
    itinerary: trip.itinerary
      .map((stop) => ({ time: stop.time.trim(), title: stop.title.trim(), detail: stop.detail.trim() }))
      .filter((stop) => stop.time || stop.title || stop.detail),
    inclusions: lines(trip.inclusions),
    closing: closingTitle || closingBody.length ? { title: closingTitle, body: closingBody } : null,
    photos: trip.photos.map((photo) => ({ ...photo, alt: photo.alt.trim() })),
    map: trip.map && trip.map.section < sections.length ? { ...trip.map, photo: { ...trip.map.photo, alt: trip.map.photo.alt.trim() } } : null,
  };
}
