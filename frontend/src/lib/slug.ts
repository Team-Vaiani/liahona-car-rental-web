import type { ImageRatio } from "@/assets/config";

/** A web address part: lower-case letters and digits in words joined by hyphens. */
export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** A name as a web address part, e.g. "Toyota HiAce Grandia" → "toyota-hiace-grandia". */
export function slugify(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** A photo's shape from its size: a long banner (a collage) is "wide". */
export function ratioOf(width: number, height: number): ImageRatio {
  const ratio = width / height;
  if (ratio >= 2.2) return "wide";
  if (ratio >= 1.6) return "video";
  if (ratio >= 1.2) return "photo";
  return "square";
}
