import type { BookingDetails } from "@/api/bookings";
import { content } from "@/content";
import { OUTSIDE_AREA, type DeliveryQuote, type GeoPoint } from "@/lib/delivery";
import { MAPS_API_KEY } from "@/lib/maps";
import { paymentMethodName } from "@/lib/payment-options";
import { amountOwed, balanceDue, splitDownPayment, type Quote } from "@/lib/pricing";
import { countRentalDays } from "@/lib/rental";
import type { Vehicle } from "@/types";
import type { FlowState } from "./flow-store";

interface TripPoint {
  location: string;
  /** The pin the customer put on the map (saved bookings), shown to staff. */
  point?: GeoPoint | null;
  /** Not given for a transfer's drop-off (only the pick-up has a time). */
  date?: string;
  time?: string;
}

/** Everything the summary card shows, in one plain shape. */
export interface SummaryData {
  vehicle: { name: string; meta: string } | null;
  /**
   * A Tours & Transfers booking: the label of the first row ("Transfer", "Tour", …) and of the price line.
   * Null for a car booking.
   */
  trip?: { label: string; line: string; returnLabel: string } | null;
  pickup: TripPoint | null;
  returnTrip: TripPoint | null;
  days: number | null;
  /** The days in the price, when an approved change made the rental longer or shorter than booked. */
  pricedDays?: number;
  /** "Vehicle only" or "With a driver", once a vehicle is chosen. */
  option: string | null;
  dailyRate: number | null;
  vehicleTotal: number | null;
  /** The driver line, for "With a driver" only. */
  driverRate: number | null;
  driverTotal: number | null;
  /** Bringing the car to the pick-up place, and fetching it from the return place (when there is a fee). */
  delivery: { label: string; fee: number } | null;
  collection: { label: string; fee: number } | null;
  /** Set when a place has no fee yet (outside the areas, or no pin): our team arranges it. */
  deliveryNote: string | null;
  /** Additional charges of approved changes. */
  extraCharges?: number;
  total: number | null;
  /** What is left to pay on a booking whose first price is paid (an additional charge). */
  stillDue?: number;
  /** Paid above the price, after a change made the booking cheaper. */
  toRefund?: number;
  /**
   * "Pay at pick-up": the down payment and the balance left for pick-up (0: received, or cancelled). `paidWith` is set once
   * the down payment has been paid (on a saved booking).
   */
  downPayment: { amount: number; balance: number; paidWith: string | null } | null;
  /** The person who booked (their contact details), not the hired driver. */
  renter: { name: string; email: string; phone: string } | null;
  payment: string | null;
}

const optionLabel = (withDriver: boolean) =>
  withDriver ? content.booking.driverOption.withDriver : content.booking.driverOption.vehicleOnly;

const areaName = (area: string) => content.delivery.areas[area] ?? area;

/**
 * The note for places our team still has to price: outside every area, or (with the maps, where a pin
 * can be set) without a pin. `null` areas = no pin.
 */
function deliveryNote(areas: (string | null)[]): string | null {
  const unpriced = areas.some((area) => area === OUTSIDE_AREA || (area === null && MAPS_API_KEY !== ""));
  return unpriced ? content.delivery.summaryArranged : null;
}

const vehicleMeta = (vehicle: Vehicle) =>
  vehicle.seats !== undefined
    ? `${content.vehicleCard.type(vehicle.category)} · ${content.vehicleCard.seats(vehicle.seats)}`
    : content.vehicleCard.type(vehicle.category);

/** Summary of a booking that is still being filled in. */
export function summaryFromFlow({
  state,
  vehicle,
  quote,
  areas = { pickup: null, return: null },
  payAtPickup = false,
}: {
  state: FlowState;
  vehicle: Vehicle | null;
  quote: Quote | null;
  /** The pick-up and return places' delivery areas (useBookingQuote), null for no pin. */
  areas?: { pickup: DeliveryQuote | null; return: DeliveryQuote | null };
  /** True on the payment step while "Pay at pick-up" is chosen. */
  payAtPickup?: boolean;
}): SummaryData {
  const rental = state.rental;
  const split = quote && payAtPickup ? splitDownPayment(quote.total) : null;
  return {
    vehicle: vehicle ? { name: vehicle.name, meta: vehicleMeta(vehicle) } : null,
    pickup: rental ? { location: rental.pickupLocation, date: rental.pickupDate, time: rental.pickupTime } : null,
    returnTrip: rental
      ? { location: rental.returnLocation, date: rental.returnDate, time: rental.returnTime }
      : null,
    days: quote?.days ?? null,
    option: quote ? optionLabel(quote.withDriver) : null,
    dailyRate: quote?.dailyRate ?? null,
    vehicleTotal: quote?.vehicleTotal ?? null,
    driverRate: quote?.withDriver ? quote.driverRate : null,
    driverTotal: quote?.withDriver ? quote.driverTotal : null,
    delivery:
      quote && quote.deliveryFee > 0 && areas.pickup
        ? { label: content.delivery.summaryDelivery(areas.pickup.name ?? areaName(areas.pickup.area)), fee: quote.deliveryFee }
        : null,
    collection:
      quote && quote.collectionFee > 0 && areas.return
        ? { label: content.delivery.summaryCollection(areas.return.name ?? areaName(areas.return.area)), fee: quote.collectionFee }
        : null,
    deliveryNote: rental && quote ? deliveryNote([areas.pickup?.area ?? null, areas.return?.area ?? null]) : null,
    total: quote?.total ?? null,
    downPayment: split ? { amount: split.downPayment, balance: split.balance, paidWith: null } : null,
    renter: state.customer,
    payment: null,
  };
}

/**
 * Summary of a saved booking. It shows the prices the booking was made at. `payAtPickup` is for
 * the pay page while "Pay at pick-up" is chosen (before anything is paid).
 */
export function summaryFromBooking(
  details: BookingDetails,
  { payAtPickup = false }: { payAtPickup?: boolean } = {},
): SummaryData {
  const { booking, vehicle, customer, payment } = details;
  const owed = amountOwed(booking, payment);
  const split = payAtPickup && !payment ? splitDownPayment(booking.total) : null;
  const trip = booking.trip;
  return {
    vehicle: trip
      ? { name: trip.name, meta: content.booking.summary.passengers(booking.passengers ?? 1) }
      : vehicle
        ? { name: vehicle.name, meta: vehicleMeta(vehicle) }
        : null,
    trip: trip
      ? {
          label: content.booking.summary.tripKind[trip.kind],
          line: content.booking.summary.tripLine[trip.kind],
          returnLabel: content.booking.summary.dropoff,
        }
      : null,
    pickup: { location: booking.pickupLocation, point: booking.pickupPoint, date: booking.pickupDate, time: booking.pickupTime },
    returnTrip: trip
      ? trip.kind === "transfers"
        ? { location: booking.returnLocation }
        : null
      : { location: booking.returnLocation, point: booking.returnPoint, date: booking.returnDate ?? undefined, time: booking.returnTime ?? undefined },
    // Only the van hire runs by the day.
    days:
      trip && trip.kind !== "hire"
        ? null
        : booking.returnDate && booking.returnTime
          ? countRentalDays({ ...booking, returnDate: booking.returnDate, returnTime: booking.returnTime })
          : booking.days,
    pricedDays: booking.days,
    option: trip ? null : optionLabel(booking.withDriver),
    dailyRate: booking.dailyRate,
    vehicleTotal: booking.vehicleTotal,
    driverRate: booking.withDriver ? booking.driverRate : null,
    driverTotal: booking.withDriver ? booking.driverTotal : null,
    delivery:
      booking.deliveryFee > 0
        ? { label: content.delivery.summaryDelivery(areaName(booking.pickupArea ?? "")), fee: booking.deliveryFee }
        : null,
    collection:
      booking.collectionFee > 0
        ? { label: content.delivery.summaryCollection(areaName(booking.returnArea ?? "")), fee: booking.collectionFee }
        : null,
    deliveryNote: deliveryNote([booking.pickupArea, booking.returnArea]),
    extraCharges: booking.extraCharges,
    total: booking.total,
    stillDue: Math.max(0, owed),
    toRefund: Math.max(0, -owed),
    downPayment: payment?.downPayment
      ? {
          amount: payment.downPayment.amount,
          balance: balanceDue(booking, payment),
          // Not "paid" yet while staff check a payment made by QR code.
          paidWith: payment.status === "processing" ? null : paymentMethodName(payment.downPayment.method, payment.methodName),
        }
      : split
        ? { amount: split.downPayment, balance: split.balance, paidWith: null }
        : null,
    renter: { name: customer.name, email: customer.email, phone: customer.phone },
    payment: payment ? paymentMethodName(payment.method, payment.methodName) : null,
  };
}
