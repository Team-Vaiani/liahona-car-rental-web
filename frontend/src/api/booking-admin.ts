import { content } from "@/content";
import { canTransition } from "@/lib/booking-status";
import { searchBookings, type BookingListParams, type BookingListResult } from "@/lib/booking-search";
import { needsDocuments, type ActivityType, type BookingStatus, type CancellationKind, type DocumentKind, type OnlinePaymentMethod } from "@/lib/constants";
import type { Booking, BookingChange, BookingDocuments, Payment } from "@/types";
import { requireStaff } from "./auth";
import type { BookingDetails } from "./bookings";
import { ApiError, check, toApiError, unwrap, fetchAll } from "./client";
import {
  one,
  toBooking,
  toBookingChange,
  toCustomer,
  toPayment,
  toVehicle,
  type BookingChangeRow,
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

/** A short-lived private link to the customer's screenshot of a QR code payment. */
async function signProof(path: string | null | undefined): Promise<string | null> {
  if (!path) return null;
  const { data } = await db().storage.from(DOCUMENTS_BUCKET).createSignedUrl(path, SIGNED_URL_SECONDS);
  // Without the file, staff can still check the money by the amount and reference.
  return data?.signedUrl ?? null;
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
    payment: paymentRow ? { ...toPayment(paymentRow), proofUrl: await signProof(paymentRow.proof_path) } : null,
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
 * method the customer reported). `downPaymentOnly`: only the down payment arrived, whatever the customer
 * chose; the balance is then recorded at pick-up with markPaymentReceived. The database saves the payment
 * and logs it on the customer (mark_booking_paid).
 */
export async function markBookingPaid(
  bookingId: string,
  method: OnlinePaymentMethod | null,
  downPaymentOnly = false,
  /** For "other": the name of the QR code the company added itself. */
  methodName: string | null = null,
): Promise<Booking> {
  await requireStaff();
  const json = unwrap(
    await db().rpc("mark_booking_paid", {
      booking_id: bookingId,
      method,
      down_payment_only: downPaymentOnly,
      // Only sent when needed: a database without …_own_qr_codes.sql does not know it.
      ...(method === "other" && { method_name: methodName }),
    }),
  ) as { booking: BookingRow; payment: PaymentRow | null };
  // "Booking confirmed", with the receipt, follows (the database queues it, …_email_outbox.sql).
  return toBooking(json.booking, json.payment?.id ?? null);
}

/** The money a customer says they sent did not arrive: the booking waits for payment again. */
export async function markPaymentNotReceived(id: string): Promise<void> {
  const { data: proof, error } = await db().rpc("payment_not_received", { booking_id: id });
  if (error) throw toApiError(error);
  // The database cannot remove files. One left behind is only a stray private file.
  if (proof) await db().storage.from(DOCUMENTS_BUCKET).remove([proof as string]);
}

/**
 * Records that the customer has paid the balance (used for pay-at-pick-up bookings). `amount` is the balance
 * staff saw: if it changed meanwhile, or is no longer due, nothing is recorded ("not_payable").
 */
export async function markPaymentReceived({ id, amount }: { id: string; amount: number }): Promise<void> {
  check(await db().rpc("receive_balance", { booking_id: id, amount }));
}

/** What goes back to the customer for a reason for cancelling, as the Rental Terms say. */
export interface RefundQuote {
  /** The refund. For an exception after a no-show: the most that can go back. */
  amount: number;
  paid: number;
  method: OnlinePaymentMethod;
  /** Whether PayMongo can send it back: the payment was made there, and covers the refund. */
  online: boolean;
}

/**
 * "exception": a refund after a no-show, at the company's discretion. "difference": what the customer paid
 * above the price of a booking that got cheaper; the booking goes on.
 */
export type RefundKind = CancellationKind | "exception" | "difference";

export async function getRefundQuote(bookingId: string, kind: RefundKind): Promise<RefundQuote> {
  const quote = unwrap(await db().rpc("booking_refund_quote", { booking_id: bookingId, kind })) as {
    amount: number;
    paid: number;
    method: OnlinePaymentMethod;
    online_amount: number;
  };
  return { amount: quote.amount, paid: quote.paid, method: quote.method, online: quote.online_amount > 0 && quote.amount <= quote.online_amount };
}

export interface RefundInput {
  id: string;
  kind: RefundKind;
  reason: string;
  /** Staff send the money back themselves (paid by QR code or by hand, or PayMongo would not refund it). */
  byHand: boolean;
  /** For an exception or a difference: how much goes back. */
  amount?: number;
}

/**
 * Cancels a booking that has a payment, and refunds what the Rental Terms say for its `kind` (nothing, for a
 * no-show). Runs on the server (src/app/api/bookings/[id]/refund), which refunds through the payment gateway
 * first. The database checks the Bookings permission, cancels the booking, logs it and emails the customer.
 */
export async function refundBooking({ id, ...input }: RefundInput): Promise<Booking> {
  const response = await fetch(`/api/bookings/${encodeURIComponent(id)}/refund`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  }).catch(() => {
    // No answer: the refund may have gone through.
    throw new ApiError("The connection was lost", 503, "refund_uncertain");
  });
  const body = (await response.json().catch(() => null)) as
    | { booking: { booking: BookingRow; payment: PaymentRow | null } }
    | { error: { message: string; code: ApiError["code"] } }
    | null;
  if (!body || "error" in body) {
    throw new ApiError(body?.error.message ?? "The server did not answer", response.status, body?.error.code ?? "refund_uncertain");
  }
  return toBooking(body.booking.booking, body.booking.payment?.id ?? null);
}

/** A booking's approved changes, oldest first. */
export async function listBookingChanges(bookingId: string): Promise<BookingChange[]> {
  await requireStaff();
  const rows = unwrap(
    await db().from("booking_changes").select("*").eq("booking_id", bookingId).order("created_at"),
  ) as BookingChangeRow[];
  return rows.map(toBookingChange);
}

export interface ChangeBookingInput {
  id: string;
  vehicleId: string;
  pickupDate: string;
  pickupTime: string;
  returnDate: string;
  returnTime: string;
  /** Another charge agreed with the customer (0 for none). The price follows the vehicle and the number of days by itself. */
  charge: number;
  note: string;
  /** Another vehicle at the booked daily rate instead of its own. */
  keepRate: boolean;
}

/** Changes a confirmed booking's dates or vehicle, or extends a rental under way (change_booking). */
export async function changeBooking(input: ChangeBookingInput): Promise<void> {
  check(
    await db().rpc("change_booking", {
      booking_id: input.id,
      vehicle_id: input.vehicleId,
      pickup_date: input.pickupDate,
      pickup_time: input.pickupTime,
      return_date: input.returnDate,
      return_time: input.returnTime,
      charge: input.charge,
      note: input.note,
      keep_rate: input.keepRate,
    }),
  );
}

/** Records that what a change left to pay was received, for a booking that was already paid. */
export async function receiveExtraPayment({ id, amount }: { id: string; amount: number }): Promise<void> {
  check(await db().rpc("receive_extra_payment", { booking_id: id, amount }));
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
