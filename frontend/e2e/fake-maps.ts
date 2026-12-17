import type { Page } from "./test";

/**
 * Stand-ins for the map services, for tests: three places for the suggestions (Geoapify), one street
 * address for any spot tapped on the map, and blank map tiles. No network or billing. The maps are the
 * real Leaflet ones; `tap`, `drag` and `pinOf` reach them through the map box's label.
 * The site only shows them when it was built with NEXT_PUBLIC_GEOAPIFY_API_KEY (any value).
 */

export const AIRPORT = {
  id: "place-airport",
  main: "Mactan-Cebu International Airport",
  secondary: "Lapu-Lapu City, Cebu, Philippines",
  position: { lat: 10.3075, lng: 123.9794 },
};
export const PLACES = [
  AIRPORT,
  { id: "place-terminal", main: "Mactan Terminal 2", secondary: "Lapu-Lapu City, Cebu, Philippines", position: { lat: 10.31, lng: 123.98 } },
  { id: "place-palawan", main: "Puerto Princesa International Airport", secondary: "Puerto Princesa, Palawan, Philippines", position: { lat: 9.7421, lng: 118.7587 } },
];
/** What the pretend address lookup answers for any spot. */
export const STREET_ADDRESS = "12 Fake Street, Puerto Princesa City, Palawan, Philippines";
export const fullText = (place: (typeof PLACES)[number]) => `${place.main}, ${place.secondary}`;

export type LatLng = { lat: number; lng: number };

/** A blank 1×1 PNG, for every map tile. */
const TILE = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=", "base64");

/** Answers the site's requests to the map services with the stand-ins. */
export async function fakeMaps(page: Page) {
  await page.route("https://tile.openstreetmap.org/**", (route) => route.fulfill({ contentType: "image/png", body: TILE }));
  await page.route("https://api.geoapify.com/v1/geocode/autocomplete?**", (route) => {
    const text = (new URL(route.request().url()).searchParams.get("text") ?? "").toLowerCase();
    const results = PLACES.filter((p) => `${p.main} ${p.secondary}`.toLowerCase().includes(text)).map((p) => ({
      place_id: p.id,
      name: p.main,
      formatted: fullText(p),
      address_line1: p.main,
      address_line2: p.secondary,
      lat: p.position.lat,
      lon: p.position.lng,
    }));
    return route.fulfill({ json: { results } });
  });
  await page.route("https://api.geoapify.com/v1/geocode/reverse?**", (route) => {
    const url = new URL(route.request().url());
    const [lat, lon] = ["lat", "lon"].map((key) => Number(url.searchParams.get(key)));
    return route.fulfill({ json: { results: [{ place_id: "street", formatted: STREET_ADDRESS, lat, lon }] } });
  });
}

/** The Leaflet map drawn in the box with this label (src/lib/maps.ts keeps it on the box). */
type MapLike = {
  fire: (name: string, data?: object) => void;
  eachLayer: (fn: (layer: { getLatLng?: () => LatLng; setLatLng?: (p: LatLng) => void; fire: MapLike["fire"] }) => void) => void;
};

/** Waits until the map with this label is drawn (Leaflet loads on first use). */
const mapReady = (page: Page, mapLabel: string) =>
  page.waitForFunction((label) => Boolean((document.querySelector(`[aria-label="${label}"]`) as unknown as { __map?: unknown } | null)?.__map), mapLabel);

/** Taps the map with this label at a spot, like a visitor's tap there. */
export const tap = async (page: Page, mapLabel: string, position: LatLng) => {
  await mapReady(page, mapLabel);
  await page.evaluate(
    ([label, latlng]) => {
      const box = document.querySelector(`[aria-label="${label}"]`) as unknown as { __map: MapLike };
      box.__map.fire("click", { latlng });
    },
    [mapLabel, position] as const,
  );
};

/** Drags the pin of the map with this label to a spot. */
export const drag = async (page: Page, mapLabel: string, position: LatLng) => {
  await mapReady(page, mapLabel);
  await page.evaluate(
    ([label, latlng]) => {
      const box = document.querySelector(`[aria-label="${label}"]`) as unknown as { __map: MapLike };
      box.__map.eachLayer((layer) => {
        if (!layer.setLatLng) return;
        layer.setLatLng(latlng);
        layer.fire("dragend");
      });
    },
    [mapLabel, position] as const,
  );
};

/** Where the pin of the map with this label is (null = no pin, or no map yet). */
export const pinOf = (page: Page, mapLabel: string) =>
  page.evaluate((label) => {
    const box = document.querySelector(`[aria-label="${label}"]`) as unknown as { __map?: MapLike } | null;
    let pin: LatLng | null = null;
    box?.__map?.eachLayer((layer) => {
      if (layer.getLatLng) {
        const { lat, lng } = layer.getLatLng();
        pin = { lat, lng };
      }
    });
    return pin;
  }, mapLabel);
