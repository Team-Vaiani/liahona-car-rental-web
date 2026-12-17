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
  /** Set to an image path (e.g. "/images/logo.svg") to replace the wordmark. */
  src: "/images/logo.png" as string | null,
  /** Optional second file used only in dark mode. Leave null to use `src` in both themes. */
  srcDark: "/images/logo-dark.png" as string | null,
  alt: "Ela's Car Rental",
  /** The light file's own size (sets the shape). The logo is shown at a fixed height, see Logo. */
  width: 480,
  height: 165,
  /** The dark file's own size. */
  darkWidth: 480,
  darkHeight: 169,
};

export const images = {
  /** Home page backdrop: a beach with a rock islet, supplied by the business (kept byte for byte as supplied, since it is
   * already compressed and Next re-encodes it per screen size). Set src to null to show no backdrop. */
  backdrop: {
    src: "/images/backdrop.webp",
    alt: "",
    label: "Home backdrop",
    ratio: "wide",
  },
  /** Home page backdrop behind the featured vehicles: a street at sunset, supplied by the client. */
  featuredBackdrop: {
    src: "/images/featured-backdrop.webp",
    alt: "",
    label: "Featured vehicles backdrop",
    ratio: "wide",
  },
  /** Tours & Transfers page backdrop: Islas de Gigantes, Carles, Iloilo (Wikimedia Commons). */
  toursBackdrop: {
    src: "/images/tours/gigantes-wide.jpg",
    alt: "",
    label: "Tours & Transfers backdrop",
    ratio: "wide",
    credit: {
      author: "Patrick Poculan",
      license: "CC BY 2.0",
      href: "https://commons.wikimedia.org/wiki/File:Gigantes_Island.jpg",
    },
  },
  team: { src: null, alt: "Our team", label: "Team photo", ratio: "square" },
  contact: { src: null, alt: "Map or office photo", label: "Map / office photo", ratio: "video" },
  vehicle: { src: null, alt: "Vehicle photo", label: "Vehicle photo", ratio: "photo" },
  avatar: { src: null, alt: "Person photo", label: "Photo", ratio: "square" },
} satisfies Record<string, ImageAsset>;

export type ImageKey = keyof typeof images;

/**
 * The empty frames each of the home page's two renter photo carousels ("Group Tours & Guests" and "Car
 * Renters with Actual Units") shows until staff switch on a photo for it (Admin → Website editor → Renter photos; src/api/rental-photos.ts).
 */
export const rentalPhotoSlots: ImageAsset[] = Array.from({ length: 8 }, () => ({
  src: null,
  alt: "A renter with the unit they rented",
  label: "Renter with their unit",
  ratio: "post" as const,
}));

/**
 * Tours & Transfers photos, one per route or tour, keyed by the item's name in content.specialOffers.priceLists
 * (a transfer shows where it ends up). They are all the owner's own photos, marked `original` and served as sent
 * from /public/images/tours.
 */

export const tourPhotos: Record<string, ImageAsset> = {
  // The owner's own photo (Oct 2026), the same one that ends the trip page's carousel.
  "Airport to Hotel (City Area)": {
    src: "/images/tours/airport-terminal.png",
    width: 1674,
    height: 940,
    alt: "A plane landing over the Iloilo Airport terminal",
    label: "Iloilo Airport",
    ratio: "photo",
    original: true,
    // Keeps the plane and the airport sign in the short tiles.
    focus: "50% 22%",
  },
  // The owner's own photo (Oct 2026), also in the trip page's carousel.
  "Iloilo City to Caticlan": {
    src: "/images/tours/caticlan-boracay-sandcastle.jpg",
    width: 1280,
    height: 853,
    alt: "An \"I love Boracay\" sandcastle on White Beach",
    label: "Boracay",
    ratio: "photo",
    original: true,
    // Keeps the sandcastle's lettering in the short tiles.
    focus: "50% 90%",
  },

  // The owner's own photo (Oct 2026), also in the trip page's carousel.
  "Iloilo City to Bancal Port, Carles": {
    src: "/images/tours/bancal-port.jpg",
    width: 1280,
    height: 720,
    alt: "Travellers on the pier beside outrigger boats at Bancal Port",
    label: "Bancal Port, Carles",
    ratio: "video",
    original: true,
  },
  // The owner's own photo (Oct 2026), also in the trip page's carousel.
  "Private van with driver": {
    src: "/images/tours/van-hire-collage.jpg",
    width: 1280,
    height: 512,
    alt: "An ELA's van and car on a coastal road with Panay sights behind: Miagao Church, Garin Farm, Iloilo City, Calle Real, Antique, Gigantes Islands, Kamalasag Falls and Boracay",
    label: "Panay Island",
    ratio: "wide",
    original: true,
    // Keeps the van and car in the short tiles.
    focus: "bottom",
  },
  // The owner's own photo (Oct 2026), also in the trip page's carousel.
  "Iloilo City to Concepcion": {
    src: "/images/tours/concepcion-sandbar.png",
    width: 1672,
    height: 941,
    alt: "Outrigger boats beside a white sandbar curving out to a green island off Concepcion",
    label: "Concepcion",
    ratio: "video",
    original: true,
  },
  // The owner's own photo (Oct 2026), also in the trip page's carousel.
  "City Tour": {
    src: "/images/tours/city-tour-collage.jpg",
    width: 1280,
    height: 427,
    alt: "Three ELA's cars in front of Iloilo heritage sites: a mansion, Jaro Cathedral and Calle Real",
    label: "Iloilo City",
    ratio: "wide",
    original: true,
  },
  // The owner's own photo (Oct 2026), also in the trip page's carousel.
  "City Tour + Garin Farm": {
    src: "/images/tours/garin-farm-collage.jpg",
    width: 1280,
    height: 463,
    alt: "Iloilo sights side by side: the Esplanade, an arch, Miagao Church, Garin Farm's white heaven and its lit pilgrimage walk",
    label: "Iloilo and Garin Farm",
    ratio: "wide",
    original: true,
  },

  // The owner's own photo (Oct 2026), also in the trip page's carousel.
  "Guimaras Tour": {
    src: "/images/tours/guimaras-collage.jpg",
    width: 1280,
    height: 427,
    alt: "Guimaras sights together: mangoes, pizza, windmills at sunset, the Guimaras sign before the capitol and a white-sand cove",
    label: "Guimaras",
    ratio: "wide",
    original: true,
    // Keeps the Guimaras sign in the short tiles.
    focus: "bottom",
  },

};

/**
 * The owner's own photos for the Tours & Transfers pages, named in each built-in trip's `photos` (src/content/tours.ts).
 * The files in /public/images/tours are exactly as the owner sent them. Staff change a trip's photos on Admin →
 * Website editor → Tours & transfers; these are only what the trips started with.
 */
export const tripPhotos: Record<string, ImageAsset> = {
  "airport-van": {
    src: "/images/tours/airport-van.jpg",
    width: 1280,
    height: 720,
    alt: "Travellers with suitcases boarding a white ELA's van outside Iloilo Airport",
    label: "Iloilo Airport",
    ratio: "video",
    original: true,
  },
  "airport-city-welcome": {
    src: "/images/tours/airport-city-welcome.png",
    width: 1672,
    height: 941,
    alt: "Two ELA's staff beside a white van as travellers photograph the Iloilo sign",
    label: "Iloilo City",
    ratio: "video",
    original: true,
  },
  "airport-greeting": {
    src: "/images/tours/airport-greeting.png",
    width: 1672,
    height: 941,
    alt: "ELA's staff with a welcome sign greeting travellers outside Iloilo Airport",
    label: "Iloilo Airport",
    ratio: "video",
    original: true,
  },
  "airport-terminal": tourPhotos["Airport to Hotel (City Area)"],
  "city-tour-family": {
    src: "/images/tours/city-tour-family.jpg",
    width: 1280,
    height: 853,
    alt: "A family beside a white ELA's van in front of a heritage building on Calle Real",
    label: "Calle Real, Iloilo City",
    ratio: "video",
    original: true,
  },
  "city-tour-collage": tourPhotos["City Tour"],
  "city-tour-mansion": {
    src: "/images/tours/city-tour-mansion.jpg",
    width: 1280,
    height: 853,
    alt: "A white ELA's van outside a lit-up heritage mansion at dusk",
    label: "Heritage mansion, Iloilo",
    ratio: "video",
    original: true,
  },
  "caticlan-beach-family": {
    src: "/images/tours/caticlan-beach-family.jpg",
    width: 1280,
    height: 853,
    alt: "A family on Boracay's White Beach at dusk",
    label: "Boracay",
    ratio: "video",
    original: true,
  },
  "caticlan-boracay-sandcastle": tourPhotos["Iloilo City to Caticlan"],
  "caticlan-route-map": {
    src: "/images/tours/caticlan-route-map.jpg",
    width: 1266,
    height: 1242,
    alt: "Map of the drive from Iloilo City to Caticlan Jetty Port, about 4 to 6 hours",
    label: "Route map",
    ratio: "square",
    original: true,
  },
  "caticlan-boat": {
    src: "/images/tours/caticlan-boat.jpg",
    width: 1280,
    height: 853,
    alt: "Travellers with luggage boarding a boat at the jetty",
    label: "Caticlan jetty",
    ratio: "video",
    original: true,
  },
  "caticlan-jetty-port": {
    src: "/images/tours/caticlan-jetty-port.jpg",
    width: 1280,
    height: 855,
    alt: "Travellers with suitcases at the Caticlan Jetty Port Terminal",
    label: "Caticlan Jetty Port",
    ratio: "video",
    original: true,
  },
  "caticlan-coast-van": {
    src: "/images/tours/caticlan-coast-van.jpg",
    width: 1280,
    height: 720,
    alt: "A white ELA's van on a coastal road above the sea",
    label: "Coastal road",
    ratio: "video",
    original: true,
  },
  "bancal-route-map": {
    src: "/images/tours/bancal-route-map.jpg",
    width: 1254,
    height: 1254,
    alt: "Map of the drive from Iloilo City to Bancal Port, Carles, about 4 to 5 hours",
    label: "Route map",
    ratio: "square",
    original: true,
  },
  "bancal-port": tourPhotos["Iloilo City to Bancal Port, Carles"],
  "bancal-gigantes-view": {
    src: "/images/tours/bancal-gigantes-view.jpg",
    width: 1280,
    height: 960,
    alt: "A couple at a viewpoint above a white sandbar and a green island in the Gigantes Islands",
    label: "Gigantes Islands",
    ratio: "photo",
    original: true,
  },
  "guimaras-route-map": {
    src: "/images/tours/guimaras-route-map.jpg",
    width: 1254,
    height: 1254,
    alt: "Map of the trip from Iloilo City to Guimaras by van and RoRo ferry, about 1 to 1.5 hours",
    label: "Route map",
    ratio: "square",
    original: true,
  },
  "guimaras-windmills": {
    src: "/images/tours/guimaras-windmills.jpg",
    width: 1280,
    height: 720,
    alt: "A family at a viewpoint with the Guimaras wind turbines behind them",
    label: "Guimaras windmills",
    ratio: "video",
    original: true,
  },
  "guimaras-collage": tourPhotos["Guimaras Tour"],
  "guimaras-sign": {
    src: "/images/tours/guimaras-sign.jpg",
    width: 1280,
    height: 960,
    alt: "Travellers at the colourful Guimaras sign in front of the provincial capitol, with an ELA's van",
    label: "Guimaras capitol",
    ratio: "photo",
    original: true,
  },
  "van-hire-map": {
    src: "/images/tours/van-hire-map.jpg",
    width: 1080,
    height: 1350,
    alt: "Map of Panay marking Boracay, Roxas City, Carles, Concepcion, Aningalan, Iloilo City, Miagao Church, Garin Farm and Guimaras Island",
    label: "Panay map",
    ratio: "square",
    original: true,
  },
  "van-hire-collage": tourPhotos["Private van with driver"],
  "caticlan-white-beach": {
    src: "/images/tours/caticlan-white-beach.png",
    width: 1774,
    height: 887,
    alt: "Three friends on Boracay's White Beach with a sailboat and palm trees",
    label: "Boracay",
    ratio: "video",
    original: true,
  },
  "concepcion-coast-van": {
    src: "/images/tours/concepcion-coast-van.png",
    width: 1672,
    height: 941,
    alt: "A white van on a coastal road above a beach and green hills",
    label: "Concepcion",
    ratio: "video",
    original: true,
  },
  "concepcion-route-map": {
    src: "/images/tours/concepcion-route-map.png",
    width: 1145,
    height: 1374,
    alt: "Map of the drive from Iloilo City to Concepcion, Iloilo, about 1 hr 53 min (~95 km)",
    label: "Route map",
    ratio: "square",
    original: true,
  },
  "concepcion-sandbar": tourPhotos["Iloilo City to Concepcion"],
  "concepcion-family": {
    src: "/images/tours/concepcion-family.png",
    width: 1672,
    height: 941,
    alt: "A family of five on a white sandbar with a green island behind them",
    label: "Concepcion",
    ratio: "video",
    original: true,
  },
  "garin-farm-collage": tourPhotos["City Tour + Garin Farm"],
  "garin-farm-pilgrimage": {
    src: "/images/tours/garin-farm-pilgrimage.jpg",
    width: 1280,
    height: 720,
    alt: "A family beside a red ELA's car at the lit entrance to the Garin Farm pilgrimage at dusk",
    label: "Garin Farm",
    ratio: "video",
    original: true,
  },
  "garin-farm-heaven": {
    src: "/images/tours/garin-farm-heaven.png",
    width: 1448,
    height: 1086,
    alt: "A couple in front of the white heaven sculptures and cross at Garin Farm",
    label: "Garin Farm",
    ratio: "photo",
    original: true,
  },
};
