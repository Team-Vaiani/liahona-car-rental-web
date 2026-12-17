import { z } from "zod";
import type { VehicleTag } from "@/types";

/**
 * Vehicle tags: short coloured labels on the vehicle cards and pages ("⚙️ Automatic", "⛽ Diesel"). Staff make
 * each tag once in Admin → Website editor → Vehicles → Tags and tick which ones each car has. Saved in the
 * database's vehicle_tags table (…_vehicle_tags.sql), and each car lists its tags in vehicles.tag_ids.
 */

/** The colours a tag can have. Their shades are design tokens (--tag-* in src/styles/tokens.css), per theme. */
export const TAG_COLORS = ["gray", "red", "orange", "yellow", "green", "teal", "blue", "purple", "pink"] as const;
export type TagColor = (typeof TAG_COLORS)[number];

/** Each colour's classes, written out in full so Tailwind finds them. */
export const TAG_COLOR_CLASS: Record<TagColor, string> = {
  gray: "border-tag-gray-border bg-tag-gray text-tag-gray-foreground",
  red: "border-tag-red-border bg-tag-red text-tag-red-foreground",
  orange: "border-tag-orange-border bg-tag-orange text-tag-orange-foreground",
  yellow: "border-tag-yellow-border bg-tag-yellow text-tag-yellow-foreground",
  green: "border-tag-green-border bg-tag-green text-tag-green-foreground",
  teal: "border-tag-teal-border bg-tag-teal text-tag-teal-foreground",
  blue: "border-tag-blue-border bg-tag-blue text-tag-blue-foreground",
  purple: "border-tag-purple-border bg-tag-purple text-tag-purple-foreground",
  pink: "border-tag-pink-border bg-tag-pink text-tag-pink-foreground",
};

export const MAX_TAG_LABEL = 40;
/** Room for one emoji made of several characters (e.g. a family 👨‍👩‍👧) or a few plain symbols. */
export const MAX_TAG_SYMBOL = 16;
/** The most tags one car can have. */
export const MAX_TAGS_PER_VEHICLE = 20;

/** Symbols offered with one click in the tag form; staff can type or paste any other. */
export const SUGGESTED_TAG_SYMBOLS = ["⚙️", "⛽", "🛢️", "🌿", "⚡", "🔋", "❄️", "👨‍👩‍👧", "🧳", "🐾", "📶", "🎵", "★", "✓", "♿", "🚭"];

export const isTagColor = (value: unknown): value is TagColor => TAG_COLORS.includes(value as TagColor);

/** What staff change about a tag. */
export const vehicleTagInputSchema = z.object({
  label: z.string().trim().min(1).max(MAX_TAG_LABEL),
  symbol: z.string().trim().max(MAX_TAG_SYMBOL),
  color: z.enum(TAG_COLORS),
});
export type VehicleTagInput = z.infer<typeof vehicleTagInputSchema>;

export const emptyVehicleTag = (): VehicleTagInput => ({ label: "", symbol: "", color: "gray" });

/**
 * A car's tags, in the tags' own order (Website editor → Vehicles → Tags), so every car shows them the same
 * way round. Ids of tags that no longer exist are left out.
 */
export function tagsOf(tagIds: readonly string[], tags: readonly VehicleTag[]): VehicleTag[] {
  const wanted = new Set(tagIds);
  return tags.filter((tag) => wanted.has(tag.id));
}
