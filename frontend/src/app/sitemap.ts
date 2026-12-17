import type { MetadataRoute } from "next";
import { listTours } from "@/api/tours";
import { listVehicles } from "@/api/vehicles";
import { listVlogs } from "@/api/vlogs";
import { SITE_URL } from "@/lib/site";

const STATIC_PATHS = ["/", "/vehicles", "/special-offers", "/vlogs", "/about", "/contact", "/reviews", "/review", "/privacy", "/terms"];

/** Lists every public page (including each vehicle and each tour or transfer) for search engines. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [vehicles, tours, vlogs] = await Promise.all([listVehicles(), listTours(), listVlogs()]);
  const paths = [
    ...STATIC_PATHS,
    ...vehicles.map((v) => `/vehicles/${v.slug}`),
    ...tours.map((tour) => `/special-offers/${tour.slug}`),
    ...vlogs.map((vlog) => `/vlogs/${vlog.slug}`),
  ];
  return paths.map((path) => ({ url: `${SITE_URL}${path === "/" ? "" : path}` }));
}
