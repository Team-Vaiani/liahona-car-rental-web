import { content } from "@/content";
import { canTransition } from "@/lib/booking-status";
import { searchBookings, type BookingListParams, type BookingListResult } from "@/lib/booking-search";
import { needsDocuments, type ActivityType, type BookingStatus, type DocumentKind, type OnlinePaymentMethod } from "@/lib/constants";
import { formatCurrency } from "@/lib/currency";
import type { Booking, BookingDocuments, Paginated, Payment } from "@/types";
import { requireStaff } from "./auth";
import type { BookingDetails } from "./bookings";
import { ApiError, check, toApiError, unwrap, fetchAll } from "./client";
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
import { db, DOCUMENTS_BUCKET } from "./supabase";

/**
 * Staff-side booking management. (Visitors create bookings in api/bookings.ts.) The database enforces
 * the status flow and the locked price; these functions add the activity notes.
 */

/** How long a link to a customer's document photo works. */
const SIGNED_URL_SECONDS = 10 * 60;

export async function listBookings(params: BookingListParams): Promise<BookingListResult> {
  await requireStaff();
  const rows = await fetchAll<
    BookingRow & {
      customer: { name: string } | null;
      vehicle: { name: string } | null;
      payment: { id: string; status: Payment["status"] } | { id: string; status: Payment["status"] }[] | null;
    }
  >((from, to) =>
    db().from("bookings")
      .select("*, customer:customers(name), vehicle:vehicles(name), payment:payments(id, status)")
      .order("created_at").order("id").range(from, to),
  );
  return searchBookings(
    rows.map(({ customer, vehicle, payment, ...row }) => {
      const paid = one(payment);
      return {
        ...toBooking(row, paid?.id ?? null),
        customerName: customer?.name ?? "",
        vehicleName: row.trip_name ?? vehicle?.name ?? "",
        paymentStatus: paid?.status ?? null,
      };
    }),
    params,
  );
}

/** The customer's document photos, as short-lived private links only staff can create. */
async function loadDocuments(bookingId: string): Promise<Partial<BookingDocuments> | null> {
  const rows = unwrap(
    await db().from("booking_documents").select("kind, storage_path, file_name").eq("booking_id", bookingId),
  ) as { kind: DocumentKind; storage_path: string; file_name: string }[];
  if (rows.length === 0) return null;
  const signed = unwrap(
    await db()
      .storage.from(DOCUMENTS_BUCKET)
      .createSignedUrls(
        rows.map((row) => row.storage_path),
        SIGNED_URL_SECONDS,
      ),
  );
  const urls = new Map(signed.map((item) => [item.path, item.signedUrl]));
  return Object.fromEntries(
    rows.map((row) => [row.kind, { fileName: row.file_name, dataUrl: urls.get(row.storage_path) ?? "" }]),
  ) as Partial<BookingDocuments>;
}

export async function getBookingById(id: string): Promise<BookingDetails | null> {
  await requireStaff();
  const { data, error } = await db()
    .from("bookings")
    .select("*, vehicle:vehicles(*), trip:trips(slug), customer:customers(*, contact_details(*)), payment:payments(*)")
    .eq("id", id)
    .maybeSingle();
  if (error) throw toApiError(error);
  if (!data) return null;
  const { vehicle, trip, customer, payment, ...row } = data as BookingRow & {
    vehicle: VehicleRow | null;
    trip: { slug: string } | { slug: string }[] | null;
    customer: CustomerRow;
    payment: PaymentRow | PaymentRow[] | null;
  };
  const paymentRow = one(payment);
  return {
    booking: { ...toBooking(row, paymentRow?.id ?? null), documents: await loadDocuments(id) },
    vehicle: vehicle ? toVehicle(vehicle) : null,
    tripSlug: one(trip)?.slug ?? null,
    customer: toCustomer(customer),
    payment: paymentRow ? toPayment(paymentRow) : null,
  };
}

async function addCustomerNote(customerId: string, type: ActivityType, body: string, authorId: string) {
  check(await db().from("activities").insert({ type, body, customer_id: customerId, author_id: authorId }));
}

async function loadBooking(id: string): Promise<BookingRow> {
  return unwrap(await db().from("bookings").select("*").eq("id", id).maybeSingle()) as BookingRow;
}

/** Moves a booking to its next status, if the rules allow it, and logs it on the customer. */
export async function changeBookingStatus(id: string, status: BookingStatus): Promise<Booking> {
  const { userId } = await requireStaff();
  const existing = await loadBooking(id);
  if (!canTransition(existing.status, status)) {
    throw new ApiError("That status change is not allowed", 409, "invalid_transition");
  }
  // The database also refuses to confirm a booking with documents by hand: the customer's payment does that.
  const updated = unwrap(await db().from("bookings").update({ status }).eq("id", id).select("*").single()) as BookingRow;
  await addCustomerNote(
    existing.customer_id,
    "status_change",
    content.admin.bookings.statusChangeNote(
      existing.reference,
      content.enums.bookingStatus[existing.status],
      content.enums.bookingStatus[status],
    ),
    userId,
  );
  return toBooking(updated, null);
}

/**
 * Records the staff decision on the customer's documents. Approving them confirms a paid booking, or
 * moves an unpaid one to "approved" and sends the customer a link to pay (the database does this).
 * Rejecting them (with a reason the customer sees) leaves it pending until the customer sends new photos.
 */
export async function reviewBookingDocuments(id: string, decision: "verified" | "rejected", reason = ""): Promise<Booking> {
  const { userId } = await requireStaff();
  const existing = await loadBooking(id);
  if (existing.status !== "pending" || existing.documents_status !== "pending") {
    throw new ApiError("These documents have already been checked", 409, "invalid_transition");
  }
  const updated = unwrap(
    await db()
      .from("bookings")
      .update({ documents_status: decision, rejection_reason: decision === "rejected" ? reason.trim() : null })
      .eq("id", id)
      .select("*")
      .single(),
  ) as BookingRow;
  // A booking with a driver, or a trip, has no documents: approving it approves the booking itself.
  const noDocuments = !needsDocuments({ trip: existing.trip_name, withDriver: existing.with_driver });
  await addCustomerNote(
    existing.customer_id,
    "note",
    content.admin.bookings.documentsNote(existing.reference, decision, noDocuments),
    userId,
  );
  // "Booking confirmed", "Pay now" or "New photos needed" follows (the database queues it, …_email_outbox.sql).
  return toBooking(updated, null);
}

/**
 * Records the payment of a booking waiting for it, once staff have seen the money arrive: paid by the
 * company's QR code (the customer said so), or any other way. An approved booking is confirmed; a
 * pending one is confirmed when staff approve its documents. `method` is how it was paid (null = the
 * method the customer reported). `downPaymentOnly`: the customer chose "Pay at pick-up" and paid only
 * the down payment; the balance is then recorded at pick-up with markPaymentReceived. The database saves
 * the payment and logs it on the customer (mark_booking_paid).
 */
export async function markBookingPaid(
  bookingId: string,
  method: OnlinePaymentMethod | null,
  downPaymentOnly = false,
): Promise<Booking> {
  await requireStaff();
  const json = unwrap(
    await db().rpc("mark_booking_paid", { booking_id: bookingId, method, down_payment_only: downPaymentOnly }),
  ) as { booking: BookingRow; payment: PaymentRow | null };
  // "Booking confirmed", with the receipt, follows (the database queues it, …_email_outbox.sql).
  return toBooking(json.booking, json.payment?.id ?? null);
}

/** Records that the customer has paid the balance (used for pay-at-pick-up bookings). */
export async function markPaymentReceived(bookingId: string): Promise<Payment> {
  const { userId } = await requireStaff();
  const booking = await loadBooking(bookingId);
  const updated = unwrap(
    await db().from("payments").update({ status: "paid" }).eq("booking_id", bookingId).select("*").maybeSingle(),
  ) as PaymentRow;
  const payment = toPayment(updated);
  await addCustomerNote(
    booking.customer_id,
    "note",
    content.admin.bookings.paymentNote(
      booking.reference,
      formatCurrency(payment.amount - (payment.downPayment?.amount ?? 0)),
      content.enums.paymentMethod[payment.method],
    ),
    userId,
  );
  return payment;
}

/**
 * Declines (or cancels) a paid booking and refunds the customer. Runs on the server
 * (src/app/api/bookings/[id]/refund), which refunds through the payment gateway first. `byHand`: staff
 * send the money back themselves (a payment by the company's QR code, or one the gateway would not
 * refund), and only the refund is recorded. The database checks the Bookings permission, cancels the
 * booking, logs it and emails the customer.
 */
export async function refundBooking(bookingId: string, reason: string, byHand = false): Promise<Booking> {
  const response = await fetch(`/api/bookings/${encodeURIComponent(bookingId)}/refund`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ reason, byHand }),
  });
  const body = (await response.json().catch(() => null)) as
    | { booking: { booking: BookingRow; payment: PaymentRow | null } }
    | { error: { message: string; code: ApiError["code"] } }
    | null;
  if (!body || "error" in body) {
    throw new ApiError(body?.error.message ?? "The refund failed", response.status, body?.error.code ?? "unknown");
  }
  return toBooking(body.booking.booking, body.booking.payment?.id ?? null);
}

/**
 * Deletes a booking for good (test, spam or fraudulent bookings), with its payment record, checkout
 * sessions and queued emails, and logs it on the customer (delete_booking). No money is sent back:
 * refund a real payment first. The database cannot remove files, so the customer's document photos are
 * removed from Storage here; a photo left behind is only a stray private file.
 */
export async function deleteBooking(id: string): Promise<void> {
  await requireStaff();
  const paths = unwrap(await db().rpc("delete_booking", { booking_id: id })) as string[];
  if (paths.length > 0) await db().storage.from(DOCUMENTS_BUCKET).remove(paths);
}
