/**
 * Delivery and collection fees: the company brings the car to the pick-up place and fetches it from the
 * return place, for a flat fee by area (Puerto Princesa City, the airport). The areas and fees live in the
 * database (backend/supabase/migrations/…_delivery_zones.sql), which works them out from the place's
 * pin on the map. A place typed without a pin, or outside every area, has no fee: staff arrange it.
 */

/** A spot on the map. */
export interface GeoPoint {
  lat: number;
  lng: number;
}

/** An area id from the database ('city', 'airport', …), or "outside" every area. */
export type DeliveryArea = string;
export const OUTSIDE_AREA = "outside";

/** The area of a spot and its fees, as the booking form shows them. */
export interface DeliveryQuote {
  area: DeliveryArea;
  /** The area's name, e.g. "Puerto Princesa City"; null outside every area. */
  name: string | null;
  deliveryFee: number;
  collectionFee: number;
}

/** A point as it travels in links and the saved booking: "10.720200,122.562100". */
export function pointToText(point: GeoPoint): string {
  return `${point.lat.toFixed(6)},${point.lng.toFixed(6)}`;
}

export const POINT_TEXT = /^-?\d{1,2}(\.\d+)?,-?\d{1,3}(\.\d+)?$/;

export function pointFromText(text: string | null | undefined): GeoPoint | null {
  if (!text || !POINT_TEXT.test(text)) return null;
  const [lat, lng] = text.split(",").map(Number);
  return { lat, lng };
}
