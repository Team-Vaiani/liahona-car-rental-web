import type { Booking, Payment } from "@/types";
import type { VehicleCategory } from "./constants";

/**
 * Pricing rules. Vehicle prices are a flat daily rate, and prices include VAT.
 * A quote is built from the vehicle's CURRENT rate; once a booking is created it
 * keeps that rate, so later rate changes only affect new bookings.
 */

/**
 * "With a driver": a licensed driver comes with the vehicle, charged for every rental day.
 * THE single place this rate is set; everything else (booking, summary, Tours & Transfers page) reads it.
 */
export const DRIVER_DAILY_RATE = 1000;

/**
 * "Pay at pick-up": this share of the total is paid online as a down payment when booking,
 * and the rest is paid when the customer collects the vehicle.
 */
export const DOWN_PAYMENT_RATE = 0.2;

/**
 * Rental Terms 3.1 A (b) and 4.2: kept when a customer who paid in full cancels. For the words shown to
 * customers; the database has its own copy (settings.cancellation_fee_rate) and works out every refund.
 */
export const CANCELLATION_FEE_RATE = 0.2;

/** Splits a full payment into the cancellation fee and what is refunded if the customer cancels. */
export function splitCancellation(total: number): { fee: number; refund: number } {
  const fee = Math.ceil(total * CANCELLATION_FEE_RATE);
  return { fee, refund: total - fee };
}

/** Splits a total into the down payment (rounded up to the peso) and the balance due at pick-up. */
export function splitDownPayment(total: number): { downPayment: number; balance: number } {
  const downPayment = Math.ceil(total * DOWN_PAYMENT_RATE);
  return { downPayment, balance: total - downPayment };
}

/** Motorcycles are always "Vehicle only"; cars and vans can come with a driver. */
const NO_DRIVER_CATEGORIES: readonly VehicleCategory[] = ["125cc", "150cc"];

export function offersDriver(category: VehicleCategory): boolean {
  return !NO_DRIVER_CATEGORIES.includes(category);
}

export interface Quote {
  days: number;
  dailyRate: number;
  vehicleTotal: number;
  withDriver: boolean;
  /** The driver's daily rate this quote uses (0 for "Vehicle only"). */
  driverRate: number;
  driverTotal: number;
  /** Bringing the car to the pick-up place, and fetching it from the return place (src/lib/delivery.ts). */
  deliveryFee: number;
  collectionFee: number;
  total: number;
}

/**
 * Total = (vehicle daily rate + driver daily rate, if chosen) × days, plus the delivery and collection
 * fees of the pick-up and return places.
 */
export function buildQuote({
  dailyRate,
  days,
  withDriver = false,
  driverRate = DRIVER_DAILY_RATE,
  deliveryFee = 0,
  collectionFee = 0,
}: {
  dailyRate: number;
  days: number;
  withDriver?: boolean;
  driverRate?: number;
  deliveryFee?: number;
  collectionFee?: number;
}): Quote {
  const vehicleTotal = dailyRate * days;
  const rate = withDriver ? driverRate : 0;
  const driverTotal = rate * days;
  return {
    days,
    dailyRate,
    vehicleTotal,
    withDriver,
    driverRate: rate,
    driverTotal,
    deliveryFee,
    collectionFee,
    total: vehicleTotal + driverTotal + deliveryFee + collectionFee,
  };
}

/**
 * What a change left between the price and what was paid, for a booking already paid: above 0 the customer
 * still owes it, below 0 it goes back to them. An unpaid balance is not in it (payment.amount follows the price).
 */
export function amountOwed(booking: Pick<Booking, "total" | "status">, payment: Pick<Payment, "status" | "amount"> | null): number {
  return payment?.status === "paid" && booking.status !== "cancelled" ? booking.total - payment.amount : 0;
}

/**
 * "Pay at pick-up": what is still to be paid of the balance. 0 once staff received it, and on a cancelled
 * booking, where nothing more is asked for.
 */
export function balanceDue(
  booking: Pick<Booking, "status">,
  payment: Pick<Payment, "status" | "amount" | "downPayment"> | null,
): number {
  if (!payment?.downPayment || booking.status === "cancelled") return 0;
  return payment.status === "pending" || payment.status === "processing" ? payment.amount - payment.downPayment.amount : 0;
}
