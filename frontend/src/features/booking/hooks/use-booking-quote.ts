"use client";

import { useVehicle } from "@/features/vehicles/hooks/use-vehicles";
import { buildQuote, offersDriver } from "@/lib/pricing";
import { countRentalDays } from "@/lib/rental";
import { useBookingFlow } from "./use-booking-flow";
import { useDeliveryQuote } from "./use-delivery-quote";

/**
 * The selected vehicle and the price so far, worked out from the booking in progress, including the
 * delivery and collection fees of the pick-up and return places' pins (the database adds the same).
 */
export function useBookingQuote() {
  const { state } = useBookingFlow();
  const vehicleQuery = useVehicle(state.vehicleSlug);
  const pickupArea = useDeliveryQuote(state.rental?.pickupPoint);
  const returnArea = useDeliveryQuote(state.rental?.returnPoint);

  const vehicle = vehicleQuery.data ?? null;
  const days = state.rental ? countRentalDays(state.rental) : null;
  // A driver only counts for a vehicle that offers one (never a motorcycle).
  const withDriver = vehicle !== null && state.withDriver && offersDriver(vehicle.category);
  // Wait for the fees of pinned places, so the total shown is the one that will be booked.
  const feesKnown = !(state.rental?.pickupPoint && pickupArea.isPending) && !(state.rental?.returnPoint && returnArea.isPending);
  const quote =
    vehicle && days && feesKnown
      ? buildQuote({
          dailyRate: vehicle.pricePerDay,
          days,
          withDriver,
          deliveryFee: pickupArea.data?.deliveryFee ?? 0,
          collectionFee: returnArea.data?.collectionFee ?? 0,
        })
      : null;

  return {
    vehicle,
    days,
    quote,
    /** The pick-up and return places' delivery areas, or null for a place without a pin. */
    areas: { pickup: pickupArea.data ?? null, return: returnArea.data ?? null },
    isLoading: (state.vehicleSlug !== null && vehicleQuery.isPending) || !feesKnown,
  };
}
