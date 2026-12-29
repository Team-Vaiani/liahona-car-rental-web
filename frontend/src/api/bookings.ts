import { DOCUMENT_KINDS, type DocumentKind, type OnlinePaymentMethod, type PaymentMethod, type PaymentPlan, type QrMethod } from "@/lib/constants";
import { pointFromText } from "@/lib/delivery";
import type { Booking, BookingDocuments, Customer, Payment, Vehicle } from "@/types";
import { ApiError, toApiError, unwrap } from "./client";
import type { PaymentSessionStatus } from "./payments";
import {
  one,
  toBooking,
  toCustomer,
  toPayment,
  toVehicle,
  type BookingRow,
  type CustomerRow,
  type PaymentRow,
  type VehicleRow,
} from "./rows";
import { startUpload } from "./uploads";
import { db, DOCUMENTS_BUCKET } from "./supabase";

/**
 * Bookings, from the visitor's side. Prices, references, the customer record and every rule are
 * handled by the database functions (backend/supabase/migrations/…_public_functions.sql); this file
 * uploads the photos and converts the results.
 */

export interface CreateBookingInput {
  vehicleId: string;
  /** Wherever the visitor typed or pasted (an address, or a Google Maps link). */
  pickupLocation: string;
  returnLocation: string;
  pickupDate: string;
  pickupTime: string;
  returnDate: string;
  returnTime: string;
  /** "With a driver". Ignored for a vehicle that does not offer one (motorcycles). */
  withDriver: boolean;
  /** The places' pins on the map ("lat,lng"), which decide the delivery and collection fees. */
  pickupPoint?: string;
  returnPoint?: string;
  customer: { name: string; email: string; phone: string; notes: string };
  /**
   * Photos of the customer's valid ID, proof of billing and driver's license, for staff to check. Self-drive
   * only: null for a booking with a driver, which needs no documents.
   */
  documents: BookingDocuments | null;
  /** The total the visitor was shown. If the price is different now, nothing is booked. */
  expectedTotal: number;
  /** The customer ticked "I agree to the rental terms": the database keeps when. */
  termsAccepted: boolean;
}

export interface BookingDetails {
  booking: Booking;
  /** Null for a Tours & Transfers booking (booking.trip). */
  vehicle: Vehicle | null;
  /** A trip booking's trip page, while the trip still exists. */
  tripSlug: string | null;
  customer: Customer;
  payment: Payment | null;
}

/** What the booking functions in the database return. */
export interface BookingDetailsJson {
  booking: BookingRow;
  vehicle: VehicleRow | null;
  /** Added by …_trip_bookings.sql: the trip of a trip booking, while it exists. */
  trip?: { id: string; slug: string } | null;
  /** Only { id, name } on the public status page. */
  customer: Partial<CustomerRow> & Pick<CustomerRow, "id" | "name">;
  payment: PaymentRow | null;
}

export function fromJson(json: BookingDetailsJson): BookingDetails {
  const payment = json.payment ? toPayment(json.payment) : null;
  return {
    booking: toBooking(json.booking, payment?.id ?? null),
    vehicle: json.vehicle ? toVehicle(json.vehicle) : null,
    tripSlug: json.trip?.slug ?? null,
    customer: toCustomer({
      email: "",
      phone: "",
      license_number: null,
      notes: "",
      created_at: json.booking.created_at,
      ...json.customer,
    }),
    payment,
  };
}

const EXTENSIONS: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

/**
 * Uploads the three photos of a self-drive booking to the private documents bucket,
 * in a new folder the database gives out. Visitors may add files there but never read them back; the database checks they
 * exist when the booking is sent.
 */
async function uploadDocuments(documents: Partial<BookingDocuments>, kinds: readonly DocumentKind[] = DOCUMENT_KINDS) {
  const folder = await startUpload();
  const uploaded: Record<string, { path: string; fileName: string }> = {};
  for (const kind of kinds) {
    if (!documents[kind]) throw new ApiError(`The ${kind} photo is missing`, 400, "unknown");
    const { dataUrl, fileName } = documents[kind]!;
    const blob = await (await fetch(dataUrl)).blob();
    const path = `uploads/${folder}/${kind}.${EXTENSIONS[blob.type] ?? "jpg"}`;
    const { error } = await db().storage.from(DOCUMENTS_BUCKET).upload(path, blob, { contentType: blob.type, upsert: false });
    if (error) throw new ApiError(`Could not upload the ${kind} photo: ${error.message}`, 500, "unknown");
    uploaded[kind] = { path, fileName };
  }
  return uploaded;
}

/**
 * Sends a booking request. Nothing is charged: staff check the customer's documents first, and once
 * they approve them the customer pays with payForBooking. Booking is open: any vehicle can be booked
 * for any dates, so there is no availability check.
 *
 * The database works out the price from the vehicle's CURRENT rate (never trusted from the browser),
 * plus the delivery and collection fees of the places' pins, and locks it on the booking. If it differs from expectedTotal, nothing is booked ("price_changed").
 * A signed-in customer's phone is saved to their account for next time.
 */
export async function createBooking(input: CreateBookingInput): Promise<BookingDetails> {
  // Self-drive only: a booking with a driver sends no photos (the database ignores any).
  const documents = input.withDriver || !input.documents ? null : await uploadDocuments(input.documents);
  const json = unwrap(
    await db().rpc("create_booking_request", {
      vehicle_id: input.vehicleId,
      pickup_location: input.pickupLocation,
      return_location: input.returnLocation,
      pickup_date: input.pickupDate,
      pickup_time: input.pickupTime,
      return_date: input.returnDate,
      return_time: input.returnTime,
      with_driver: input.withDriver,
      customer_name: input.customer.name,
      customer_email: input.customer.email,
      customer_phone: input.customer.phone,
      // Not asked for any more: staff read it off the driver's license photo.
      license_number: null,
      notes: input.customer.notes,
      documents,
      expected_total: input.expectedTotal,
      pickup_lat: pointFromText(input.pickupPoint)?.lat ?? null,
      pickup_lng: pointFromText(input.pickupPoint)?.lng ?? null,
      return_lat: pointFromText(input.returnPoint)?.lat ?? null,
      return_lng: pointFromText(input.returnPoint)?.lng ?? null,
      terms_accepted: input.termsAccepted,
    }),
  ) as BookingDetailsJson;
  // Paying comes next (the pay page); "Request received" and "Documents to check" are emailed once it is paid.
  return fromJson(json);
}

export interface CreateTripBookingInput {
  /** The trip's page address part (trips.slug). */
  tripSlug: string;
  /** Where the van picks the group up, and (transfers only) where it drops them off. */
  pickupLocation: string;
  dropoffLocation: string;
  /** The place's pin on the map ("lat,lng"), for the driver. */
  pickupPoint?: string;
  date: string;
  pickupTime: string;
  /** The van hire is by the day; other trips are one trip. */
  days: number;
  passengers: number;
  customer: { name: string; email: string; phone: string; notes: string };
  /** The price the visitor was shown. If the trip's price is different now, nothing is booked. */
  expectedTotal: number;
}

/**
 * Sends a Tours & Transfers booking request (create_trip_booking). As with a car, nothing is charged here:
 * the customer pays next (the pay page), then staff check the booking and confirm it, or decline and refund
 * it. Our driver drives, so no documents are asked for.
 */
export async function createTripBooking(input: CreateTripBookingInput): Promise<BookingDetails> {
  const point = pointFromText(input.pickupPoint);
  const json = unwrap(
    await db().rpc("create_trip_booking", {
      trip_slug: input.tripSlug,
      pickup_location: input.pickupLocation,
      dropoff_location: input.dropoffLocation,
      pickup_date: input.date,
      pickup_time: input.pickupTime,
      days: input.days,
      passengers: input.passengers,
      customer_name: input.customer.name,
      customer_email: input.customer.email,
      customer_phone: input.customer.phone,
      notes: input.customer.notes,
      documents: null,
      expected_total: input.expectedTotal,
      pickup_lat: point?.lat ?? null,
      pickup_lng: point?.lng ?? null,
    }),
  ) as BookingDetailsJson;
  return fromJson(json);
}

/**
 * The signed-in customer's bookings (those made with their account's confirmed email), newest first.
 * The database only returns their own.
 */
export async function listOwnBookings(): Promise<BookingDetails[]> {
  const supabase = db();
  const { data: session } = await supabase.auth.getSession();
  if (!session.session) return [];
  const rows = unwrap(
    await supabase
      .from("bookings")
      .select("*, vehicle:vehicles(*), customer:customers(*), payment:payments(*)")
      .order("created_at", { ascending: false }),
  ) as (BookingRow & { vehicle: VehicleRow | null; customer: CustomerRow | null; payment: PaymentRow | PaymentRow[] | null })[];
  return rows.flatMap(({ vehicle, customer, payment, ...booking }) => {
    if (!customer) return [];
    const paymentRow = one(payment);
    return [{ booking, vehicle, customer, payment: paymentRow } as BookingDetailsJson].map(fromJson);
  });
}

/**
 * The customer's own booking, for the pay and new-photos pages. The email is the proof of ownership
 * (the same "not_found" whether the reference or the email is wrong). ID photos are never included.
 */
export async function getOwnBooking(reference: string, email: string): Promise<BookingDetails> {
  return fromJson(unwrap(await db().rpc("get_own_booking", { reference, email })) as BookingDetailsJson);
}

export interface PayForBookingInput {
  reference: string;
  email: string;
  /** The down payment now (the rest later), or the full total. */
  plan: PaymentPlan;
  /** The fallback to PayMongo: paid by scanning the company's QR code for this method. */
  qrMethod?: QrMethod;
  /** Paid by scanning the company's QR code: the reference number on the customer's receipt. */
  manualReference?: string;
  /** Paid by scanning the company's QR code: the screenshot of the payment, a JPEG data URL (compressPhoto). */
  proof?: string;
}

export type PayForBookingResult =
  /** Send the customer to the gateway's checkout page at `url` (card, GCash or Maya, picked there). */
  | { status: "redirect"; url: string }
  /** Paid by the company's QR code: saved for staff to check. */
  | { status: "reported"; booking: Booking };

/**
 * Starts paying for a booking request, at the price locked when it was sent. Runs on the server
 * (src/app/api/payments/route.ts), which makes the gateway's checkout page; the payment is recorded
 * when the gateway confirms it, with a key the browser never sees.
 */
export async function payForBooking(input: PayForBookingInput): Promise<PayForBookingResult> {
  const response = await fetch("/api/payments", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  const body = (await response.json().catch(() => null)) as
    | { status: "redirect"; url: string }
    | { status: "reported"; booking: BookingDetailsJson }
    | { error: { message: string; code: ApiError["code"] } }
    | null;
  if (!body || "error" in body) {
    throw new ApiError(body?.error.message ?? "Payment failed", response.status, body?.error.code ?? "unknown");
  }
  if (body.status === "reported") return { status: "reported", booking: fromJson(body.booking).booking };
  return body;
}

export type PaymentCheck =
  | { status: "paid"; booking: Booking }
  /** Still waiting for the gateway; or the checkout ran out or failed (nothing was charged). */
  | { status: Exclude<PaymentSessionStatus, "paid"> };

/** Where an online payment stands. The pay page asks every few seconds once the customer is back from the checkout. */
export async function checkPayment(sessionId: string, reference: string, email: string): Promise<PaymentCheck> {
  const response = await fetch(`/api/payments/sessions/${encodeURIComponent(sessionId)}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ reference, email }),
  });
  const body = (await response.json().catch(() => null)) as
    | { status: "paid"; booking: BookingDetailsJson }
    | { status: Exclude<PaymentSessionStatus, "paid"> }
    | { error: { message: string; code: ApiError["code"] } }
    | null;
  if (!body || "error" in body) {
    throw new ApiError(body?.error.message ?? "Could not check the payment", response.status, body?.error.code ?? "unknown");
  }
  if (body.status === "paid") return { status: "paid", booking: fromJson(body.booking).booking };
  return body;
}

/** DEMO ONLY: the mock gateway's checkout session, for its stand-in checkout page. */
export interface MockCheckout {
  amount: number;
  method: PaymentMethod;
  walletMethod: OnlinePaymentMethod;
  status: PaymentSessionStatus;
}

export async function getMockCheckout(session: string): Promise<MockCheckout> {
  const response = await fetch(`/api/payments/mock-checkout?session=${encodeURIComponent(session)}`);
  if (!response.ok) throw new ApiError("Payment not found", response.status, "not_found");
  return (await response.json()) as MockCheckout;
}

/** DEMO ONLY: acts as the customer paying on the mock gateway's checkout page. */
export async function payMockCheckout(session: string): Promise<void> {
  const response = await fetch("/api/payments/mock-checkout", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ session }),
  });
  if (!response.ok) throw new ApiError("Could not simulate the payment", response.status, "unknown");
}

/**
 * The customer cancels their own booking, giving a reason. Only allowed while nothing has been paid
 * ("not_cancellable" otherwise): once paid, staff cancel and refund it.
 */
export async function cancelOwnBooking(reference: string, email: string, reason: string): Promise<Booking> {
  const json = unwrap(await db().rpc("cancel_own_booking", { reference, email, reason })) as BookingDetailsJson;
  // "Booking cancelled" (customer) and "Cancelled by the customer" (staff) follow (the database queues it, …_email_outbox.sql).
  return fromJson(json).booking;
}

/** Sends new document photos after staff rejected the first ones. They go back to staff to check. */
export async function resubmitDocuments(
  reference: string,
  email: string,
  documents: Partial<BookingDocuments>,
  kinds: readonly DocumentKind[] = DOCUMENT_KINDS,
): Promise<Booking> {
  const uploaded = await uploadDocuments(documents, kinds);
  const json = unwrap(await db().rpc("resubmit_documents", { reference, email, documents: uploaded })) as BookingDetailsJson;
  // "New photos to check" (staff) follows (the database queues it, …_email_outbox.sql).
  return fromJson(json).booking;
}

/**
 * Looks up a booking by its reference for the status page (shown right after sending the request).
 * Anyone with the reference can open it, so the customer is reduced to their name; it shows no ID
 * photos and allows no changes. Paying and sending new photos also need the email.
 */
export async function getBookingByReference(reference: string): Promise<BookingDetails | null> {
  const { data, error } = await db().rpc("get_booking_by_reference", { reference });
  if (error) throw toApiError(error);
  return data ? fromJson(data as BookingDetailsJson) : null;
}
