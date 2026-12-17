import { NextResponse, type NextRequest } from "next/server";
import { applyGatewayEvent } from "@/api/payment-sessions";
import { verifyWebhook } from "@/api/payments";
import { adminClient } from "@/api/server";

/**
 * PayMongo calls this when a checkout is paid. Register its address (https://<site>/api/payments/webhook)
 * in the PayMongo Dashboard under Developers -> Webhooks, with the event checkout_session.payment.paid,
 * and put the endpoint's secret key it shows in PAYMENT_WEBHOOK_SECRET.
 *
 * Unsigned or badly signed requests are refused: they could otherwise mark a booking paid for free.
 * A 2xx answer tells the gateway to stop; any other makes it retry, which is safe (paying is idempotent).
 */
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  // The signature covers the exact bytes sent, so read the body as text before parsing it.
  const rawBody = await request.text();
  const event = verifyWebhook(rawBody, request.headers);
  if (!event) return NextResponse.json({ error: "Invalid signature or event" }, { status: 401 });
  if (event === "ignored") return NextResponse.json({ received: true });

  try {
    await applyGatewayEvent(adminClient(), event);
  } catch (error) {
    console.error("Payment webhook failed; the gateway will retry", { providerRef: event.providerRef, error });
    return NextResponse.json({ error: "Not processed" }, { status: 500 });
  }
  return NextResponse.json({ received: true });
}
