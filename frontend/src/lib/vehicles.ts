import { z } from "zod";
import { VEHICLE_CATEGORIES, VEHICLE_STATUSES, type VehicleCategory } from "@/lib/constants";
import type { Vehicle } from "@/types";
import { MAX_TAGS_PER_VEHICLE } from "./vehicle-tags";

/**
 * The cars staff change on Admin → Website editor → Vehicles (src/features/website/components/
 * vehicles-editor.tsx), saved in the database's vehicles table, daily rates included.
 */

/** Motorcycles carry no seat count; every other type must have one (the database checks it too). */
export const needsSeats = (category: VehicleCategory) => category !== "125cc" && category !== "150cc";

export const MIN_DAILY_RATE = 100;
export const MAX_DAILY_RATE = 100_000;
export const MAX_SEATS = 60;

const imageSchema = z.object({
  src: z.string().nullable(),
  alt: z.string(),
  label: z.string(),
  ratio: z.enum(["video", "photo", "square", "wide", "portrait", "post"]),
  credit: z.object({ author: z.string(), license: z.string(), href: z.string() }).optional(),
  original: z.boolean().optional(),
  focus: z.string().optional(),
  width: z.number().optional(),
  height: z.number().optional(),
});
export type VehiclePhoto = z.infer<typeof imageSchema>;

/** Everything about a car that staff change. */
export const vehicleInputSchema = z
  .object({
    slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(80),
    name: z.string().trim().min(1).max(120),
    category: z.enum(VEHICLE_CATEGORIES),
    /** Left over from when each entry was a type of vehicle; no longer shown or edited. */
    examples: z.string().max(300),
    seats: z.number().int().min(1).max(MAX_SEATS).nullable(),
    pricePerDay: z.number().int().min(MIN_DAILY_RATE).max(MAX_DAILY_RATE),
    status: z.enum(VEHICLE_STATUSES),
    featured: z.boolean(),
    /** Formatted text (HTML from the Website editor), shown on the vehicle's page. */
    description: z.string().max(20_000),
    /** Extra rows beside the seats on the vehicle's page, e.g. "Transmission: Automatic". */
    details: z.array(z.object({ label: z.string().max(60), value: z.string().max(200) })).max(20),
    /** In order; the first is the card photo. */
    images: z.array(imageSchema).max(12),
    /** The car's tags (Website editor → Vehicles → Tags). Shown in the tags' own order. */
    tagIds: z.array(z.uuid()).max(MAX_TAGS_PER_VEHICLE),
  })
  .refine((vehicle) => !needsSeats(vehicle.category) || vehicle.seats !== null, { path: ["seats"] });
export type VehicleInput = z.infer<typeof vehicleInputSchema>;

/** A new, empty car, as the editor starts it. Hidden from the website until staff choose otherwise. */
export function emptyVehicle(): VehicleInput {
  return {
    slug: "",
    name: "",
    category: "sedan",
    examples: "",
    seats: 5,
    pricePerDay: 0,
    status: "inactive",
    featured: false,
    description: "",
    details: [],
    images: [],
    tagIds: [],
  };
}

/** The editable part of a saved car, in the schema's key order (so comparing copies is reliable). */
export function vehicleInputOf(vehicle: Vehicle): VehicleInput {
  return {
    slug: vehicle.slug,
    name: vehicle.name,
    category: vehicle.category,
    examples: vehicle.examples,
    seats: vehicle.seats ?? null,
    pricePerDay: vehicle.pricePerDay,
    status: vehicle.status,
    featured: vehicle.featured,
    description: vehicle.description ?? "",
    details: vehicle.details ?? [],
    images: vehicle.images as VehiclePhoto[],
    tagIds: vehicle.tagIds ?? [],
  };
}

/** True when formatted text has no words in it (an editor left empty gives "<p></p>"). */
export const isBlankHtml = (html: string) => html.replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").trim() === "";

/** The vehicle as it is saved: texts trimmed, empty detail rows left out, no seats for motorcycles. */
export function cleanVehicle(vehicle: VehicleInput): VehicleInput {
  return {
    ...vehicle,
    name: vehicle.name.trim(),
    examples: vehicle.examples.trim(),
    seats: needsSeats(vehicle.category) ? vehicle.seats : null,
    description: isBlankHtml(vehicle.description) ? "" : vehicle.description,
    details: vehicle.details
      .map((row) => ({ label: row.label.trim(), value: row.value.trim() }))
      .filter((row) => row.label || row.value),
    images: vehicle.images.map((image) => ({ ...image, alt: image.alt.trim() || `${vehicle.name.trim()} photo` })),
    tagIds: [...new Set(vehicle.tagIds)],
  };
}
