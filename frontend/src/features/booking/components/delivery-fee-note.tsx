"use client";

import { content } from "@/content";
import { formatCurrency } from "@/lib/currency";
import { OUTSIDE_AREA } from "@/lib/delivery";
import { MAPS_API_KEY } from "@/lib/maps";
import { useDeliveryQuote } from "../hooks/use-delivery-quote";

const t = content.delivery;

/**
 * Under a location field: what bringing the car there (delivery, at pick-up) or fetching it from
 * there (collection, at return) costs, from the place's pin; "both" when the car is returned to the
 * pick-up place. Nothing without the maps (lib/maps.ts).
 */
export function DeliveryFeeNote({ point, kind }: { point: string | undefined; kind: "delivery" | "collection" | "both" }) {
  const quote = useDeliveryQuote(point);
  if (!MAPS_API_KEY) return null;

  let text: string;
  if (!point) text = t.noPin;
  else if (quote.isPending) text = t.checking;
  else if (!quote.data) text = t.unavailable;
  else if (quote.data.area === OUTSIDE_AREA) {
    text = { delivery: t.outsideDelivery, collection: t.outsideCollection, both: t.outsideBoth }[kind];
  } else {
    const name = quote.data.name ?? quote.data.area;
    const delivery = formatCurrency(quote.data.deliveryFee);
    const collection = formatCurrency(quote.data.collectionFee);
    text = {
      delivery: t.deliveryNote(name, delivery),
      collection: t.collectionNote(name, collection),
      both: t.bothNote(name, delivery, collection),
    }[kind];
  }

  return (
    <p className="rounded-md bg-surface-muted px-3 py-2 text-sm" aria-live="polite">
      {text}
    </p>
  );
}
