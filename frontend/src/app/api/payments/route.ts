import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { ApiError, toApiError, type ApiErrorCode } from "@/api/client";
import { listPaymentOptions } from "@/api/payment-options";
import { findOwnBooking, isPayable, startCheckoutPayment } from "@/api/payment-sessions";
import { adminClient } from "@/api/server";
import { DOCUMENTS_BUCKET } from "@/api/supabase";
import { PAYMENT_PLANS } from "@/lib/constants";
import { offeredPlans, offeredQrOptions } from "@/lib/payment-options";

/**
 * Starts paying for a booking request (called by payForBooking in src/api/bookings.ts), before or after
 * staff check its documents.
 *
 * The customer pays the down payment (the rest later) or the full total (`plan`):
 * - Normally on PayMongo's checkout page (card, GCash or Maya, picked there): this saves the checkout
 *   and answers { status: "redirect", url }; the gateway sends the customer back to the pay page, and
 *   its webhook (./webhook) records the payment.
 * - The fallback, when PayMongo's page cannot be used: by scanning one of the company's own QR codes
 *   (`qrMethod`, uploaded on Payment Options). The customer sends a screenshot of the payment, which is
 *   saved for staff to check by hand ("reported").
 *
 * Only the choices switched on in the admin's Payment Options are accepted. Recording uses the
 * service-role key, which only this server has; the database re-checks the booking and the amounts.
 */
export const dynamic = "force-dynamic";

const inputSchema = z.object({
  reference: z.string().min(1),
  email: z.string().min(1),
  plan: z.enum(PAYMENT_PLANS),
  /** The fallback: paid by scanning this QR code of the company (PaymentOption.key). */
  qrMethod: z.string().min(1).max(40).optional(),
  /** Paid by QR code: the reference number on the customer's receipt, if they gave one. */
  manualReference: z.string().trim().max(100).optional(),
  /** Paid by QR code: the screenshot of the payment, as the browser scaled it down (src/lib/image.ts). */
  proof: z.string().max(4_000_000).optional(),
});

function fail(message: string, status: number, code: ApiErrorCode) {
  return NextResponse.json({ error: { message, code } }, { status });
}

/**
 * The address the customer is on (the browser's Origin header), so the gateway sends them back to the
 * same one and the email this tab remembered still applies. Only when it names this server.
 */
function siteOrigin(request: NextRequest): string {
  const origin = request.headers.get("origin");
  try {
    if (origin && new URL(origin).host === request.headers.get("host")) return origin;
  } catch {
    // Not a valid address: use the server's own.
  }
  return request.nextUrl.origin;
}

/** The picture in a JPEG data URL, or null when it is not one. */
function jpegFromDataUrl(dataUrl: string | undefined): Buffer | null {
  const prefix = "data:image/jpeg;base64,";
  if (!dataUrl?.startsWith(prefix)) return null;
  const bytes = Buffer.from(dataUrl.slice(prefix.length), "base64");
  return bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff ? bytes : null;
}

export async function POST(request: NextRequest) {
  const parsed = inputSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail("Invalid payment request", 400, "invalid_input");
  const input = parsed.data;
  const supabase = adminClient();

  // The booking must be the visitor's own (reference + email), unpaid and not overdue.
  let booking;
  try {
    booking = await findOwnBooking(supabase, input.reference, input.email);
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    return fail(error.message, error.status, error.code);
  }
  if (!isPayable(booking)) {
    return booking.has_payment || (booking.status !== "pending" && booking.status !== "approved")
      ? fail("This booking cannot be paid", 409, "not_payable")
      : fail("The payment deadline has passed", 409, "payment_overdue");
  }

  // A down payment is saved as "pay_at_pickup": the rest is paid later.
  const downPayment = input.plan === "down_payment";
  const options = await listPaymentOptions(supabase);
  if (!offeredPlans(options).includes(input.plan)) {
    return fail("This payment option is not offered", 409, "method_unavailable");
  }

  if (input.qrMethod) {
    const qrOption = offeredQrOptions(options).find((option) => option.key === input.qrMethod);
    if (!qrOption) {
      return fail("This payment method is not offered", 409, "method_unavailable");
    }
    const proof = jpegFromDataUrl(input.proof);
    if (!proof) return fail("A screenshot of the payment is needed", 400, "invalid_input");
    const proofPath = `payments/${booking.id}/${crypto.randomUUID()}.jpg`;
    const files = supabase.storage.from(DOCUMENTS_BUCKET);
    const uploaded = await files.upload(proofPath, proof, { contentType: "image/jpeg" });
    if (uploaded.error) {
      console.error("Could not save the payment screenshot", { reference: booking.reference, error: uploaded.error });
      return fail("The screenshot could not be saved", 502, "unknown");
    }
    const reported = await supabase.rpc("report_manual_payment", {
      booking_id: booking.id,
      method: downPayment ? "pay_at_pickup" : qrOption.method,
      down_payment_method: downPayment ? qrOption.method : null,
      provider_ref: input.manualReference || null,
      proof_path: proofPath,
      // Only sent when needed: a database without …_own_qr_codes.sql does not know it.
      ...(qrOption.method === "other" && { own_qr_code_id: qrOption.key }),
    });
    if (reported.error) {
      const error = toApiError(reported.error);
      // Refused: nothing was saved. Without a clear answer the payment may be saved, so the picture stays.
      if (error.code !== "unknown") await files.remove([proofPath]);
      return fail(error.message, error.status, error.code);
    }
    return NextResponse.json({ status: "reported", booking: reported.data });
  }

  try {
    const returnTo = `${siteOrigin(request)}/book/pay/${encodeURIComponent(booking.reference)}`;
    const { checkoutUrl } = await startCheckoutPayment(supabase, booking, input.plan, returnTo);
    return NextResponse.json({ status: "redirect", url: checkoutUrl });
  } catch (error) {
    if (error instanceof ApiError) return fail(error.message, error.status, error.code);
    console.error("Could not start the checkout", { reference: booking.reference, error });
    return fail("The payment page could not be opened", 502, "gateway_unavailable");
  }
}
