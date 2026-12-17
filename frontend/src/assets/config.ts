import { content } from "@/content";

/**
 * ALL images and the logo are configured here. To swap a placeholder for a real
 * image: put the file in /public/images and set its `src` (e.g. "/images/about.jpg").
 * For images hosted elsewhere, also allow the domain in next.config.ts (images.remotePatterns).
 */

export type ImageRatio = "video" | "photo" | "square" | "wide" | "portrait" | "post";

export interface ImageAsset {
  /** Path in /public, or null to show the gray placeholder box. */
  src: string | null;
  /** Text alternative for screen readers. */
  alt: string;
  /** Label shown inside the placeholder box. */
  label: string;
  ratio: ImageRatio;
  /** Who took the photo, for photos used under a licence that requires credit (shown beside the photo). */
  credit?: { author: string; license: string; href: string };
  /** The owner's own photo, served exactly as sent (not re-encoded). */
  original?: boolean;
  /** Which part of the photo a short tile keeps in view, as a CSS object-position ("50% 22%", "bottom"); the centre when left out. */
  focus?: string;
  /** The file's pixel size, so a frame that takes the photo's own shape can hold its place before it loads. */
  width?: number;
  height?: number;
}

/** The Creative Commons deed for a licence name like "CC BY-SA 4.0", which the licence asks credits to link to. */
export function licenseHref(license: string): string | undefined {
  const match = /^CC (BY(?:-SA)?) (\d\.\d)$/.exec(license);
  return match ? `https://creativecommons.org/licenses/${match[1].toLowerCase()}/${match[2]}/` : undefined;
}

export const logo = {
  /** Plain-text wordmark used until a real logo file is provided. */
  wordmark: content.site.name,
  /** The Liahona lockup (mark + wordmark) on a transparent background, cut from public/images/brand/liahona-logo.jpg. */
  src: "/images/brand/logo.png" as string | null,
  /** The same lockup recoloured for dark backgrounds (cream instead of navy). */
  srcDark: "/images/brand/logo-dark.png" as string | null,
  alt: "Liahona Tours & Car Rental",
  /** The light file's own size (sets the shape). The logo is shown at a fixed height, see Logo. */
  width: 1925,
  height: 480,
  /** The dark file's own size. */
  darkWidth: 1925,
  darkHeight: 480,
};

export const images = {
  /** Home page backdrop photo. Null: the hero is drawn from the brand's own shapes (see .hero-brand in globals.css).
   * To use a photo of Palawan, put it in /public/images and set src (e.g. "/images/el-nido.webp"). */
  backdrop: {
    src: null,
    alt: "",
    label: "Home backdrop",
    ratio: "wide",
  },
  /** Home page backdrop behind the featured vehicles. Null: no photo. */
  featuredBackdrop: {
    src: null,
    alt: "",
    label: "Featured vehicles backdrop",
    ratio: "wide",
  },
  team: { src: null, alt: "Our team", label: "Team photo", ratio: "square" },
  contact: { src: null, alt: "Map or office photo", label: "Map / office photo", ratio: "video" },
  vehicle: { src: null, alt: "Vehicle photo", label: "Vehicle photo", ratio: "photo" },
  avatar: { src: null, alt: "Person photo", label: "Photo", ratio: "square" },
} satisfies Record<string, ImageAsset>;

/**
 * The empty frames each of the home page's two renter photo carousels shows until staff switch on a photo for it
 * (Admin → Website editor → Renter photos; src/api/rental-photos.ts).
 */
export const rentalPhotoSlots: ImageAsset[] = Array.from({ length: 8 }, () => ({
  src: null,
  alt: "A renter with the unit they rented",
  label: "Renter with their unit",
  ratio: "post" as const,
}));

export type ImageKey = keyof typeof images;
