"use client";

import { useQuery } from "@tanstack/react-query";
import { getDeliveryQuote } from "@/api/delivery";

/** The delivery area and fees of a pin ("lat,lng"); null data for no pin. */
export function useDeliveryQuote(point: string | undefined) {
  return useQuery({
    queryKey: ["delivery-quote", point ?? null],
    queryFn: () => getDeliveryQuote(point),
    enabled: Boolean(point),
    staleTime: 5 * 60_000,
  });
}
