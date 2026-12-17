import { pointFromText, type DeliveryQuote } from "@/lib/delivery";
import { requireStaff } from "./auth";
import { ApiError, toApiError, unwrap } from "./client";
import { db } from "./supabase";

/** Delivery and collection fees by area (see src/lib/delivery.ts). */

/** The area of a pin ("lat,lng") and its fees, or null for no pin. */
export async function getDeliveryQuote(pointText: string | null | undefined): Promise<DeliveryQuote | null> {
  const point = pointFromText(pointText);
  if (!point) return null;
  const json = unwrap(await db().rpc("delivery_quote", { lat: point.lat, lng: point.lng })) as {
    area: string;
    name: string | null;
    delivery_fee: number;
    collection_fee: number;
  };
  return { area: json.area, name: json.name, deliveryFee: json.delivery_fee, collectionFee: json.collection_fee };
}

export interface DeliveryZone {
  id: string;
  name: string;
  deliveryFee: number;
  collectionFee: number;
}

export const MAX_DELIVERY_FEE = 100_000;

/** The areas and their fees, for Website editor → Delivery fees (the outlines are left out). */
export async function listDeliveryZones(): Promise<DeliveryZone[]> {
  const rows = unwrap(
    await db().from("delivery_zones").select("id, name, delivery_fee, collection_fee").order("priority").order("id"),
  ) as { id: string; name: string; delivery_fee: number; collection_fee: number }[];
  return rows.map((row) => ({ id: row.id, name: row.name, deliveryFee: row.delivery_fee, collectionFee: row.collection_fee }));
}

/** Changes an area's fees. Only new bookings use them: existing bookings keep their fees. */
export async function updateDeliveryFees(id: string, deliveryFee: number, collectionFee: number): Promise<void> {
  await requireStaff();
  for (const fee of [deliveryFee, collectionFee]) {
    if (!Number.isInteger(fee) || fee < 0 || fee > MAX_DELIVERY_FEE) throw new ApiError("Invalid fee", 400, "invalid_price");
  }
  const { data, error } = await db()
    .from("delivery_zones")
    .update({ delivery_fee: deliveryFee, collection_fee: collectionFee })
    .eq("id", id)
    .select("id")
    .maybeSingle();
  if (error) throw toApiError(error);
  if (!data) throw new ApiError("You are not allowed to do this", 403, "forbidden");
}
