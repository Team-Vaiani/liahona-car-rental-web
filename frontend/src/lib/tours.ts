import { z } from "zod";
import type { Tour } from "@/types";
import { pictureSchema } from "./site-content";

/**
 * The tours staff change on Admin → Website editor → Tours (src/features/website/components/tours-editor.tsx),
 * saved in the database's trips table (src/api/tours.ts).
 */

export const MAX_TOUR_PRICE = 1_000_000;
export const MAX_TOUR_STOPS = 30;

/** A tour photo: the file, and what it shows (empty = the tour's or place's name). */
export const tourPhotoSchema = z.object({
  file: pictureSchema.refine((file) => file !== null),
  alt: z.string().max(200),
});

/** Everything about a tour that staff change. Its web address part is made from its name when it is added. */
export const tourInputSchema = z.object({
  name: z.string().trim().min(1).max(120),
  description: z.string().max(300),
  /** Whole pesos; null shows "Contact Us for Rates". */
  price: z.number().int().min(1).max(MAX_TOUR_PRICE).nullable(),
  priceUnit: z.string().max(40),
  photo: tourPhotoSchema.nullable(),
  stops: z.array(z.object({ name: z.string().trim().min(1).max(120), photo: tourPhotoSchema.nullable() })).max(MAX_TOUR_STOPS),
  published: z.boolean(),
});
export type TourInput = z.infer<typeof tourInputSchema>;

/** A new, empty tour, as the editor starts it. Hidden from the website until staff show it. */
export function emptyTour(): TourInput {
  return { name: "", description: "", price: null, priceUnit: "", photo: null, stops: [], published: false };
}

/** The editable part of a saved tour, in the schema's key order (so comparing copies is reliable). */
export function tourInputOf(tour: Tour): TourInput {
  const { name, description, price, priceUnit, photo, stops, published } = tour;
  return { name, description, price, priceUnit, photo, stops, published };
}

/** The tour as it is saved: texts trimmed, empty places left out, and no price unit without a price. */
export function cleanTour(tour: TourInput): TourInput {
  return {
    ...tour,
    name: tour.name.trim(),
    description: tour.description.trim(),
    priceUnit: tour.price === null ? "" : tour.priceUnit.trim(),
    stops: tour.stops.map((stop) => ({ ...stop, name: stop.name.trim() })).filter((stop) => stop.name || stop.photo),
  };
}
