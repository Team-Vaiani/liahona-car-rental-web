/**
 * The maps and place suggestions for the pick-up and return fields: Leaflet draws the maps from
 * OpenStreetMap's tiles, and Geoapify (an OpenStreetMap search service) suggests places and names a
 * spot tapped on the map.
 *
 * Optional: without NEXT_PUBLIC_GEOAPIFY_API_KEY the fields stay plain text boxes, as before. The key is
 * public by design (it is sent to every visitor's browser), so restrict it in Geoapify to this site's
 * addresses (README, section 8).
 */

import type * as Leaflet from "leaflet";
import type { GeoPoint } from "./delivery";

export const MAPS_API_KEY = process.env.NEXT_PUBLIC_GEOAPIFY_API_KEY ?? "";

/** Where the map opens before a place is chosen: Puerto Princesa, where the company is. */
export const DEFAULT_MAP_CENTER: GeoPoint = { lat: 9.7392, lng: 118.7353 };
const DEFAULT_ZOOM = 12;
/** How close the map zooms in on a chosen place. */
const PLACE_ZOOM = 16;

/** Suggestions are limited to places in this country (ISO 3166-1 alpha-2). */
const REGION = "ph";
const SUGGESTION_COUNT = 5;

/**
 * OpenStreetMap's own tiles: free, for sites with modest traffic like this one, as long as the credit
 * below stays visible (operations.osmfoundation.org/policies/tiles). Dark mode darkens the same tiles
 * (globals.css, .map-tiles), so the map never has to be redrawn when the theme changes.
 */
const TILES = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const CREDITS =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> · ' +
  'search by <a href="https://www.geoapify.com/">Geoapify</a>';

const GEOAPIFY = "https://api.geoapify.com/v1/geocode";

export interface PlaceSuggestion {
  id: string;
  /** The full text put in the field, e.g. "Puerto Princesa International Airport, Puerto Princesa, Palawan, Philippines". */
  text: string;
  /** The place's name, e.g. "Puerto Princesa International Airport". */
  main: string;
  /** Where it is, e.g. "Puerto Princesa, Palawan, Philippines". */
  secondary: string;
  /** Where to put the pin. */
  position: GeoPoint;
}

/** One place in Geoapify's answers (only the fields used here). */
interface GeoapifyPlace {
  place_id: string;
  lat: number;
  lon: number;
  name?: string;
  formatted?: string;
  address_line1?: string;
  address_line2?: string;
}

async function geoapify(path: string, params: Record<string, string>, signal?: AbortSignal): Promise<GeoapifyPlace[]> {
  const query = new URLSearchParams({ ...params, lang: "en", format: "json", apiKey: MAPS_API_KEY });
  const response = await fetch(`${GEOAPIFY}/${path}?${query}`, { signal });
  if (!response.ok) throw new Error(`Geoapify answered ${response.status}`);
  const { results } = (await response.json()) as { results?: GeoapifyPlace[] };
  return results ?? [];
}

/** Places in the Philippines matching what was typed, best match first (those near Puerto Princesa first). */
export async function fetchPlaceSuggestions(input: string, signal?: AbortSignal): Promise<PlaceSuggestion[]> {
  const results = await geoapify(
    "autocomplete",
    {
      text: input,
      filter: `countrycode:${REGION}`,
      bias: `proximity:${DEFAULT_MAP_CENTER.lng},${DEFAULT_MAP_CENTER.lat}`,
      limit: String(SUGGESTION_COUNT),
    },
    signal,
  );
  return results.map((place) => {
    const main = place.name ?? place.address_line1 ?? place.formatted ?? "";
    return {
      id: place.place_id,
      text: place.formatted ?? main,
      main,
      secondary: place.address_line2 ?? "",
      position: { lat: place.lat, lng: place.lon },
    };
  });
}

/** "lat, lng", for a spot with no address. Six decimals is about 10 cm. */
const coordinates = ({ lat, lng }: GeoPoint) => `${lat.toFixed(6)}, ${lng.toFixed(6)}`;

/**
 * What to put in the field for a spot tapped on the map: the nearest named place or street address,
 * else the coordinates.
 */
export async function describeMapSpot(position: GeoPoint): Promise<string> {
  try {
    const [place] = await geoapify("reverse", { lat: String(position.lat), lon: String(position.lng) });
    return place?.formatted ?? coordinates(position);
  } catch {
    // E.g. Geoapify cannot be reached: the coordinates still say exactly where.
    return coordinates(position);
  }
}

let leafletLibrary: Promise<typeof Leaflet> | null = null;

/** Loads Leaflet once, on first use, so pages without a map never download it. */
function loadLeaflet(): Promise<typeof Leaflet> {
  leafletLibrary ??= (async () => {
    const leaflet = await import("leaflet");
    const L = (leaflet as { default?: typeof Leaflet }).default ?? leaflet;
    // The gesture plugin adds itself to a global `L`, which a bundled Leaflet does not set.
    (window as unknown as { L: typeof Leaflet }).L = L;
    await import("leaflet-gesture-handling");
    return L;
  })().catch((error) => {
    // Let a later attempt try again (e.g. after the connection comes back).
    leafletLibrary = null;
    throw error;
  });
  return leafletLibrary;
}

/** The pin, drawn in the site's colors (globals.css, .map-pin) so it follows the theme. */
const pinIcon = (L: typeof Leaflet) =>
  L.divIcon({
    className: "map-pin",
    html: '<svg viewBox="0 0 24 32" aria-hidden="true"><path d="M12 1C5.9 1 1 5.9 1 12c0 8.3 11 19 11 19s11-10.7 11-19C23 5.9 18.1 1 12 1z"/><circle cx="12" cy="12" r="4.5"/></svg>',
    iconSize: [28, 38],
    iconAnchor: [14, 38],
  });

/**
 * A map in `element`. Gestures are "cooperative": on a phone, one finger scrolls the page and two move
 * the map; on a computer, Ctrl + scroll zooms.
 */
async function drawMap(element: HTMLElement, center: GeoPoint, zoom: number, signal: AbortSignal) {
  const L = await loadLeaflet();
  // The component went away (or React drew it twice) while Leaflet loaded: leave the box alone.
  signal.throwIfAborted();
  const map = L.map(element, { center, zoom, gestureHandling: true } as Leaflet.MapOptions);
  // Short enough for one line on a phone: the credits OpenStreetMap and Geoapify ask for, nothing else.
  map.attributionControl.setPrefix(false);
  L.tileLayer(TILES, { attribution: CREDITS, maxZoom: 19, className: "map-tiles" }).addTo(map);
  // For the end-to-end tests (e2e/fake-maps.ts), which tap the map at exact spots.
  (element as HTMLElement & { __map?: Leaflet.Map }).__map = map;
  return { L, map };
}

export interface PlaceMap {
  /** Moves the pin (and the map) to a place; null takes the pin away. */
  setPin: (position: GeoPoint | null) => void;
  destroy: () => void;
}

/** Draws a map in `element`. Tapping the map or dragging the pin calls `onPick` with the spot. */
export async function createPlaceMap(
  element: HTMLElement,
  { label, onPick, signal }: { label: string; onPick: (position: GeoPoint) => void; signal: AbortSignal },
): Promise<PlaceMap> {
  const { L, map } = await drawMap(element, DEFAULT_MAP_CENTER, DEFAULT_ZOOM, signal);
  const marker = L.marker(DEFAULT_MAP_CENTER, { icon: pinIcon(L), draggable: true, title: label });

  map.on("click", (event: Leaflet.LeafletMouseEvent) => onPick({ lat: event.latlng.lat, lng: event.latlng.lng }));
  marker.on("dragend", () => {
    const { lat, lng } = marker.getLatLng();
    onPick({ lat, lng });
  });

  return {
    setPin(position) {
      if (!position) {
        marker.remove();
        return;
      }
      marker.setLatLng(position).addTo(map);
      map.setView(position, Math.max(map.getZoom(), PLACE_ZOOM));
    },
    destroy() {
      map.remove();
    },
  };
}

/**
 * Draws a map in `element` with a fixed pin at `position`, to look at (the pin cannot be moved). For
 * staff seeing where a customer put their pin, and the office on the Contact page.
 */
export async function createPinMap(
  element: HTMLElement,
  { label, position, signal }: { label: string; position: GeoPoint; signal: AbortSignal },
): Promise<{ destroy: () => void }> {
  const { L, map } = await drawMap(element, position, PLACE_ZOOM, signal);
  L.marker(position, { icon: pinIcon(L), title: label, keyboard: false, interactive: false }).addTo(map);
  return {
    destroy() {
      map.remove();
    },
  };
}

/** A link that opens the spot in Google Maps (the app on a phone), e.g. for directions. Free, no key. */
export const googleMapsLink = ({ lat, lng }: GeoPoint) => `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
