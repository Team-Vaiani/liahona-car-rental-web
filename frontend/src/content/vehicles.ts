import type { ImageAsset } from "@/assets/config";
import type { VehicleCategory } from "@/lib/constants";
import type { Vehicle } from "@/types";

/**
 * The catalog the site shows while it has no Supabase connection (see src/api/vehicles.ts). With a connection,
 * staff edit the same list in Admin → Website editor → Vehicles (the vehicles table).
 *
 * One entry per CAR, each with its own card and page. PLACEHOLDER fleet and rates, carried over from the reference
 * system: replace them with Liahona's own cars and rates (Admin → Website editor → Vehicles).
 *
 * Photos: transparent cutouts of each model with a soft floor shadow, framed so every car has the same size and
 * floor line, with the number plate showing the Liahona logo: public/images/vehicles/photos/<type>-<model>.webp.
 * Like the motorcycles' studio cutouts (public/images/vehicles/<slug>-front.webp), they are drawn on the shared
 * vehicle stage, so every vehicle sits on the same backdrop. Swap in photos of Liahona's own units when they are ready.
 */

function modelPhoto(file: string, name: string): ImageAsset {
  return {
    src: `/images/vehicles/photos/${file}.webp`,
    alt: `${name}, front corner view`,
    label: `${name} photo`,
    ratio: "photo",
    width: 1600,
    height: 1200,
  };
}

function cutout(slug: string, name: string): ImageAsset {
  return { src: `/images/vehicles/${slug}-front.webp`, alt: `${name}, front corner view`, label: `${name} photo`, ratio: "photo" };
}

interface Seed {
  slug: string;
  name: string;
  category: VehicleCategory;
  seats?: number;
  pricePerDay: number;
  featured?: boolean;
  /** The photo's file under public/images/vehicles/photos/, without ".webp". */
  photo?: string;
}

/** In the order shown to customers. Rates and seats are the ones each car's type had; staff change them per car. */
const cars: Seed[] = [
  { slug: "toyota-fortuner", name: "Toyota Fortuner", category: "suv", seats: 8, pricePerDay: 4000, featured: true, photo: "suv-toyota-fortuner" },
  { slug: "mitsubishi-montero", name: "Mitsubishi Montero", category: "suv", seats: 8, pricePerDay: 4000, photo: "suv-mitsubishi-montero" },
  { slug: "ford-everest", name: "Ford Everest", category: "suv", seats: 8, pricePerDay: 4000, photo: "suv-ford-everest" },
  { slug: "toyota-avanza", name: "Toyota Avanza", category: "mpv", seats: 8, pricePerDay: 2600, featured: true, photo: "mpv-toyota-avanza" },
  { slug: "suzuki-ertiga", name: "Suzuki Ertiga", category: "mpv", seats: 8, pricePerDay: 2600, photo: "mpv-suzuki-ertiga" },
  { slug: "mitsubishi-xpander", name: "Mitsubishi Xpander", category: "mpv", seats: 8, pricePerDay: 2600, photo: "mpv-mitsubishi-xpander" },
  { slug: "hyundai-stargazer", name: "Hyundai Stargazer", category: "mpv", seats: 8, pricePerDay: 2600, photo: "mpv-hyundai-stargazer" },
  { slug: "toyota-innova", name: "Toyota Innova", category: "mpv", seats: 8, pricePerDay: 2600, photo: "mpv-toyota-innova" },
  { slug: "toyota-vios", name: "Toyota Vios", category: "sedan", seats: 5, pricePerDay: 1800, featured: true, photo: "sedan-toyota-vios" },
  { slug: "mitsubishi-mirage", name: "Mitsubishi Mirage", category: "sedan", seats: 5, pricePerDay: 1800, photo: "sedan-mitsubishi-mirage" },
  { slug: "suzuki-dzire", name: "Suzuki Dzire", category: "sedan", seats: 5, pricePerDay: 1800, photo: "sedan-suzuki-dzire" },
  { slug: "toyota-ativ", name: "Toyota Ativ", category: "sedan", seats: 5, pricePerDay: 1800, photo: "sedan-toyota-ativ" },
  { slug: "toyota-wigo", name: "Toyota Wigo", category: "hatchback", seats: 5, pricePerDay: 1600, photo: "hatchback-toyota-wigo" },
  { slug: "kia-picanto", name: "Kia Picanto", category: "hatchback", seats: 5, pricePerDay: 1600, photo: "hatchback-kia-picanto" },
  { slug: "toyota-commuter-deluxe", name: "Toyota Commuter Deluxe", category: "van", seats: 15, pricePerDay: 4500, featured: true, photo: "van-toyota-commuter-deluxe" },
  { slug: "toyota-hiace-grandia", name: "Toyota HiAce Grandia", category: "van", seats: 15, pricePerDay: 4500, photo: "van-toyota-hiace-grandia" },
  { slug: "nissan-nv350", name: "Nissan NV350", category: "van", seats: 15, pricePerDay: 4500, photo: "van-nissan-nv350" },
  { slug: "toyota-hilux", name: "Toyota Hilux", category: "pickup", seats: 5, pricePerDay: 3500, photo: "pickup-toyota-hilux" },
  { slug: "nissan-navara", name: "Nissan Navara", category: "pickup", seats: 5, pricePerDay: 3500, photo: "pickup-nissan-navara" },
  { slug: "125cc", name: "Motorcycle (125cc and below)", category: "125cc", pricePerDay: 550 },
  { slug: "150cc", name: "Motorcycle (150cc–160cc)", category: "150cc", pricePerDay: 700 },
];

export const fallbackVehicles: Vehicle[] = cars.map((car, i) => ({
  id: `veh-${String(i + 1).padStart(2, "0")}`,
  slug: car.slug,
  name: car.name,
  category: car.category,
  examples: "",
  ...(car.seats !== undefined ? { seats: car.seats } : {}),
  pricePerDay: car.pricePerDay,
  status: "available",
  featured: car.featured ?? false,
  featuredPosition: 0,
  images: [car.photo ? modelPhoto(car.photo, car.name) : cutout(car.slug, car.name)],
  tagIds: [],
  tags: [],
}));
