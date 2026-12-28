import { pictureUrl } from "@/api/site-content";
import { content } from "@/content";
import type { Tour, TourPhoto } from "@/types";

/**
 * Where each tour lies from Puerto Princesa. Staff write tours by name only, so the direction comes from the places
 * below, found in the tour's name. A tour whose place is not here still shows, only without a direction: to give it
 * one, add the place.
 */

const HOME = { lat: 9.74, lon: 118.74 };

/** The first match wins. */
const PLACES: { match: RegExp; lat: number; lon: number }[] = [
  { match: /underground river/i, lat: 10.193, lon: 118.927 },
  { match: /el nido/i, lat: 11.18, lon: 119.39 },
  { match: /port barton/i, lat: 10.411, lon: 119.178 },
  { match: /san vicente/i, lat: 10.528, lon: 119.254 },
  { match: /balabac/i, lat: 7.991, lon: 117.062 },
  { match: /coron\b/i, lat: 11.999, lon: 120.205 },
  { match: /\bnarra\b/i, lat: 9.269, lon: 118.404 },
  { match: /brooke'?s point/i, lat: 8.774, lon: 117.836 },
];
const IN_TOWN = /city tour|puerto princesa/i;

export interface Spot {
  /** Kilometres east and south of Puerto Princesa. */
  x: number;
  y: number;
  /** Degrees clockwise from north. */
  bearing: number;
}

export interface CompassPhoto {
  title: string;
  /** Null shows the brand's compass star. */
  src: string | null;
  alt: string;
}

/** A tour as the compass shows it. */
export interface CompassTour extends Spot {
  slug: string;
  title: string;
  /** A few letters, for the row of tour names. */
  short: string;
  description: string;
  price: number | null;
  priceUnit: string;
  /** False: nobody told the compass where it is, so it draws no line to it. */
  known: boolean;
  /** Its direction and distance in words, long and short, or "". */
  where: string;
  whereShort: string;
  direction: string;
  photos: CompassPhoto[];
}

/** Direction and distance from Puerto Princesa along the surface of the earth, as the chart in coast.ts has them. */
function spotOf({ lat, lon }: { lat: number; lon: number }): Spot & { km: number } {
  const rad = Math.PI / 180;
  const [a, b, d] = [HOME.lat * rad, lat * rad, (lon - HOME.lon) * rad];
  const angle = Math.atan2(Math.sin(d) * Math.cos(b), Math.cos(a) * Math.sin(b) - Math.sin(a) * Math.cos(b) * Math.cos(d));
  const km = 6371 * Math.acos(Math.min(1, Math.sin(a) * Math.sin(b) + Math.cos(a) * Math.cos(b) * Math.cos(d)));
  return { x: Math.sin(angle) * km, y: -Math.cos(angle) * km, bearing: (angle / rad + 360) % 360, km };
}

const placeIn = (name: string) => PLACES.find((place) => place.match.test(name));

const photoOf = (title: string, photo: TourPhoto | null): CompassPhoto => ({
  title,
  src: photo && pictureUrl(photo.file),
  alt: photo?.alt || title,
});

export function compassTour(tour: Tour): CompassTour {
  const t = content.tours.compass;
  const title = tour.name.replace(/,\s*Palawan$/i, "");
  const withPhoto = tour.stops.filter((stop) => stop.photo);
  const base = {
    slug: tour.slug,
    title,
    short: title.split(",")[0],
    description: tour.description,
    price: tour.price,
    priceUnit: tour.priceUnit,
    photos: withPhoto.length > 0 ? withPhoto.map((stop) => photoOf(stop.name, stop.photo)) : [photoOf(title, tour.photo)],
  };
  const place = placeIn(tour.name);
  if (place) {
    const { km, ...spot } = spotOf(place);
    const degrees = Math.round(spot.bearing) % 360;
    const point = Math.round(spot.bearing / 22.5) % 16;
    const direction = t.direction(degrees, t.points[point].name);
    return {
      ...base,
      ...spot,
      known: true,
      direction: t.fromTown(direction),
      where: t.where(direction, Math.round(km / 5) * 5),
      whereShort: t.direction(degrees, t.points[point].letters),
    };
  }
  if (IN_TOWN.test(tour.name)) {
    // A tour of the city itself: the star points to the first place it visits that the compass knows.
    const first = tour.stops.map((stop) => placeIn(stop.name)).find(Boolean);
    return { ...base, x: 0, y: 0, bearing: first ? spotOf(first).bearing : 0, known: true, direction: t.inTown, where: t.inTown, whereShort: t.inTownShort };
  }
  return { ...base, x: 0, y: 0, bearing: 0, known: false, direction: "", where: "", whereShort: "" };
}
