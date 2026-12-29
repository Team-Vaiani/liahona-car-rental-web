"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { createBooking } from "@/api/bookings";
import { ApiError } from "@/api/client";
import { accountKey, ownBookingsKey } from "@/features/account/hooks/use-account";
import { vehicleKeys } from "@/features/vehicles/hooks/use-vehicles";
import { rememberBookingEmail } from "../remembered-email";
import { useBookingFlow } from "./use-booking-flow";
import { useBookingQuote } from "./use-booking-quote";

/** The last step: save the booking request (with the documents, for self-drive), then go and pay for it. Nothing is charged here. */
export function useSubmitStep() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { state } = useBookingFlow();
  const { vehicle, quote } = useBookingQuote();

  const mutation = useMutation({
    mutationFn: createBooking,
    onSuccess: (details, input) => {
      // The confirmation page shows these straight away (with the renter's contact details, which the
      // public status page leaves out).
      queryClient.setQueryData(["booking", details.booking.reference], details);
      // The pay page opens the booking with this email, without asking for it.
      rememberBookingEmail(details.booking.reference, input.customer.email);
      // A signed-in customer's phone was just saved to their account.
      queryClient.invalidateQueries({ queryKey: accountKey });
      queryClient.invalidateQueries({ queryKey: ownBookingsKey });
      router.push(`/book/pay/${details.booking.reference}`);
    },
    onError: (error) => {
      // Reload the vehicle so the price shown is the current one.
      if (error instanceof ApiError && error.code === "price_changed") {
        queryClient.invalidateQueries({ queryKey: vehicleKeys.all });
      }
    },
  });

  const error = mutation.error ? (mutation.error instanceof ApiError ? mutation.error : new ApiError("Unknown")) : null;

  return {
    /** Stays true after success, while the page moves on to paying. */
    isBusy: mutation.isPending || mutation.isSuccess,
    /** Why the request could not be sent, or null. */
    error,
    submit: (termsAccepted: boolean) => {
      const { rental, customer, documents } = state;
      if (!rental || !vehicle || !customer || !quote) return;
      // Self-drive only: a booking with a driver sends no photos.
      if (!quote.withDriver && !documents) return;
      mutation.mutate({
        vehicleId: vehicle.id,
        pickupLocation: rental.pickupLocation,
        returnLocation: rental.returnLocation,
        pickupDate: rental.pickupDate,
        pickupTime: rental.pickupTime,
        returnDate: rental.returnDate,
        returnTime: rental.returnTime,
        withDriver: quote.withDriver,
        pickupPoint: rental.pickupPoint,
        returnPoint: rental.returnPoint,
        customer,
        documents: quote.withDriver ? null : documents,
        expectedTotal: quote.total,
        termsAccepted,
      });
    },
  };
}
