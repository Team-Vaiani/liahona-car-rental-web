import type { BookingDetails } from "@/api/bookings";
import { content } from "@/content";
import { paymentDeadline } from "@/lib/booking-status";
import { balanceDue } from "@/lib/pricing";
import type { EmailBooking } from "./templates";

export * from "./templates";
export { setEmailPhone } from "./layout";
export type { RenderedEmail } from "./layout";

/** Turns a saved booking into what the email templates need. */
export function toEmailBooking({ booking, vehicle, customer, payment }: BookingDetails): EmailBooking {
  return {
    reference: booking.reference,
    customerName: customer.name,
    vehicleName: booking.trip?.name ?? vehicle?.name ?? "",
    trip: booking.trip
      ? {
          label: content.booking.summary.tripKind[booking.trip.kind],
          passengers: content.booking.summary.passengers(booking.passengers ?? 1),
        }
      : null,
    pickup: { location: booking.pickupLocation, date: booking.pickupDate, time: booking.pickupTime },
    returnTrip: booking.trip
      ? booking.trip.kind === "transfers"
        ? { location: booking.returnLocation }
        : null
      : { location: booking.returnLocation, date: booking.returnDate ?? booking.pickupDate, time: booking.returnTime ?? booking.pickupTime },
    total: booking.total,
    downPayment: payment?.downPayment?.amount ?? null,
    balance: balanceDue(booking, payment),
    paymentDeadline: paymentDeadline(booking),
    rejectionReason: booking.rejectionReason ?? null,
    deliveryFee: booking.deliveryFee,
    collectionFee: booking.collectionFee,
    cancellationReason: booking.cancellation?.reason ?? null,
    withDriver: booking.withDriver,
  };
}
