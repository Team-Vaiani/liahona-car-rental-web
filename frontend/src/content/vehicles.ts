import type { VehicleCategory } from "@/lib/constants";
import type { Vehicle } from "@/types";

/**
 * The catalog the site shows while it has no Supabase connection (see src/api/vehicles.ts). With a connection,
 * staff edit the same list in Admin → Website editor → Vehicles (the vehicles table).
 *
 * One entry per CAR, each with its own card and page. PLACEHOLDER fleet and rates, carried over from the reference
 * system: replace them with Liahona's own cars, rates and photos (Admin → Website editor → Vehicles).
 */

interface Seed {
  slug: string;
  name: string;
  category: VehicleCategory;
  seats?: number;
  pricePerDay: number;
  featured?: boolean;
}

/** In the order shown to customers. Rates and seats are the ones each car's type had; staff change them per car. */
const cars: Seed[] = [
  { slug: "toyota-fortuner", name: "Toyota Fortuner", category: "suv", seats: 8, pricePerDay: 4000, featured: true },
  { slug: "mitsubishi-montero", name: "Mitsubishi Montero", category: "suv", seats: 8, pricePerDay: 4000 },
  { slug: "ford-everest", name: "Ford Everest", category: "suv", seats: 8, pricePerDay: 4000 },
  { slug: "toyota-avanza", name: "Toyota Avanza", category: "mpv", seats: 8, pricePerDay: 2600, featured: true },
  { slug: "suzuki-ertiga", name: "Suzuki Ertiga", category: "mpv", seats: 8, pricePerDay: 2600 },
  { slug: "mitsubishi-xpander", name: "Mitsubishi Xpander", category: "mpv", seats: 8, pricePerDay: 2600 },
  { slug: "hyundai-stargazer", name: "Hyundai Stargazer", category: "mpv", seats: 8, pricePerDay: 2600 },
  { slug: "toyota-innova", name: "Toyota Innova", category: "mpv", seats: 8, pricePerDay: 2600 },
  { slug: "toyota-vios", name: "Toyota Vios", category: "sedan", seats: 5, pricePerDay: 1800, featured: true },
  { slug: "mitsubishi-mirage", name: "Mitsubishi Mirage", category: "sedan", seats: 5, pricePerDay: 1800 },
  { slug: "suzuki-dzire", name: "Suzuki Dzire", category: "sedan", seats: 5, pricePerDay: 1800 },
  { slug: "toyota-ativ", name: "Toyota Ativ", category: "sedan", seats: 5, pricePerDay: 1800 },
  { slug: "toyota-wigo", name: "Toyota Wigo", category: "hatchback", seats: 5, pricePerDay: 1600 },
  { slug: "kia-picanto", name: "Kia Picanto", category: "hatchback", seats: 5, pricePerDay: 1600 },
  { slug: "toyota-commuter-deluxe", name: "Toyota Commuter Deluxe", category: "van", seats: 15, pricePerDay: 4500, featured: true },
  { slug: "toyota-hiace-grandia", name: "Toyota HiAce Grandia", category: "van", seats: 15, pricePerDay: 4500 },
  { slug: "nissan-nv350", name: "Nissan NV350", category: "van", seats: 15, pricePerDay: 4500 },
  { slug: "toyota-hilux", name: "Toyota Hilux", category: "pickup", seats: 5, pricePerDay: 3500 },
  { slug: "nissan-navara", name: "Nissan Navara", category: "pickup", seats: 5, pricePerDay: 3500 },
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
  // No photos yet: the cards show the empty photo frame until staff upload Liahona's own (Website editor → Vehicles).
  images: [],
  tagIds: [],
  tags: [],
}));
