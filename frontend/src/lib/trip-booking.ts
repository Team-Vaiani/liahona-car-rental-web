import { content } from "@/content";
import type { Booking, TourKind } from "@/types";
import { addDaysISO, formatDateLong } from "./dates";

/**
 * Tours & Transfers bookings (…_trip_bookings.sql): a trip is booked for a date and a pick-up time, at the
 * trip's fixed price. Only the van with driver is hired by the day.
 */

/** Days the van can be hired for in one booking (the database allows the same). */
export const MAX_HIRE_DAYS = 30;
/** The most passengers a booking takes (the database allows the same). */
export const MAX_PASSENGERS = 100;

/** The price of a trip: the fixed price, or the daily rate times the days for the van hire. */
export function tripTotal(kind: TourKind, price: number, days: number): number {
  return kind === "hire" ? price * days : price;
}

/** When a booking runs, in a line: "5 Nov 2026 to 7 Nov 2026" for a car, the date (and days) for a trip. */
export function bookingDatesText(booking: Pick<Booking, "trip" | "pickupDate" | "returnDate" | "days">): string {
  if (!booking.trip || !booking.returnDate) {
    if (booking.trip?.kind === "hire" && booking.days > 1) {
      return content.tripBooking.hireDates(
        formatDateLong(booking.pickupDate),
        formatDateLong(addDaysISO(booking.pickupDate, booking.days - 1)),
      );
    }
    return formatDateLong(booking.pickupDate);
  }
  return content.account.bookings.dates(formatDateLong(booking.pickupDate), formatDateLong(booking.returnDate));
}
