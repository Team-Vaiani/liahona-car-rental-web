import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { CHECKOUT_METHODS, type GatewayMethod } from "@/lib/constants";
import { SHOW_MOCK_CONTROLS } from "@/lib/site";
import {
  checkoutPayment,
  createCheckoutSession,
  expireCheckoutSession,
  PAYMONGO_SIGNATURE_HEADER,
  PaymongoError,
  readPaymongoWebhook,
  refundPayment,
} from "./paymongo";

/**
 * ALL payment-gateway logic lives in this one file. SERVER ONLY apart from its types (it uses Node's
 * crypto). The gateway is PayMongo (./paymongo.ts); PAYMENT_GATEWAY=mock (the default) keeps everything
 * on the website for demos and tests.
 *
 * How an online payment works:
 *   1. createCheckout makes a checkout page at the gateway for the exact amount: the down payment or the
 *      full total. The pay page sends the customer there, and they pick card, GCash or Maya on it.
 *   2. The customer pays on PayMongo's page and is sent back to the pay page (success or cancel URL).
 *   3. The gateway POSTs a signed event to /api/payments/webhook; verifyWebhook checks the signature and
 *      turns it into a GatewayEvent, which records the payment (src/api/payment-sessions.ts). The pay
 *      page also asks the gateway itself (fetchCheckoutPayment) in case the webhook is late or lost.
 *
 * SECURITY: this website never receives, holds or sends card numbers, expiry dates or CVVs: they are
 * typed on PayMongo's own page. This code only ever sees the result.
 *
 * The mock gateway's checkout page is the website's own /book/pay/<reference>/mock-checkout, whose
 * buttons stand in for paying (or not). It exists only while the demo controls are shown.
 */

/** Which gateway takes online payments: "paymongo", or "mock" (the default) for demos. */
export const PAYMENT_GATEWAY: "paymongo" | "mock" = process.env.PAYMENT_GATEWAY === "paymongo" ? "paymongo" : "mock";

/** MOCK ONLY: the header carrying the mock webhook's signature (HMAC-SHA256 of the raw body, hex). */
export const MOCK_SIGNATURE_HEADER = "x-payment-signature";

export interface CheckoutRequest {
  /** Amount to charge in PHP: the total, or the down payment. */
  amount: number;
  /** The booking reference, shown on the checkout page and in the customer's wallet history. */
  reference: string;
  downPayment: boolean;
  customer: { name: string; email: string; phone: string };
  /** Where the gateway sends the customer back to. */
  successUrl: string;
  cancelUrl: string;
}

export interface Checkout {
  /** Which gateway made the checkout page. */
  provider: "paymongo" | "mock";
  /** The gateway's id for it; its webhook names it. */
  providerRef: string;
  /** Where the customer pays. */
  checkoutUrl: string;
}

export type PaymentSessionStatus = "awaiting_payment" | "paid" | "expired" | "failed";

/** What the gateway told us about a checkout (by webhook, or when asked). */
export interface GatewayEvent {
  providerRef: string;
  outcome: "paid" | "failed" | "expired";
  /** Paid: the gateway's id for the payment itself (refunds name it). */
  paymentRef?: string | null;
  /** Paid: how the customer paid on the checkout page, when the gateway says. */
  paidWith?: GatewayMethod | null;
}

export async function createCheckout(request: CheckoutRequest): Promise<Checkout> {
  const name = request.downPayment ? `Down payment for booking ${request.reference}` : `Car rental booking ${request.reference}`;
  if (PAYMENT_GATEWAY === "paymongo") {
    const session = await createCheckoutSession({
      amount: request.amount,
      methods: CHECKOUT_METHODS,
      name,
      description: name,
      reference: request.reference,
      customer: request.customer,
      successUrl: request.successUrl,
      cancelUrl: request.cancelUrl,
      metadata: { booking_reference: request.reference },
    });
    return { provider: "paymongo", providerRef: session.id, checkoutUrl: session.checkoutUrl };
  }

  // Nothing takes online payments: never fall back to the demo.
  if (!SHOW_MOCK_CONTROLS) throw new Error("Online payments are switched off");

  // MOCK: the website's own stand-in page. Its buttons act as the customer paying (or giving up).
  const providerRef = `MOCK-CS-${randomBytes(6).toString("hex").toUpperCase()}`;
  const query = new URLSearchParams({ session: providerRef, success: request.successUrl, cancel: request.cancelUrl });
  const origin = new URL(request.successUrl).origin;
  return {
    provider: "mock",
    providerRef,
    checkoutUrl: `${origin}/book/pay/${encodeURIComponent(request.reference)}/mock-checkout?${query}`,
  };
}

/** Stops an old checkout from being paid. Best effort: a payment that still arrives is noted for a refund. */
export async function expireCheckout(provider: string, providerRef: string): Promise<void> {
  if (provider !== "paymongo") return;
  try {
    await expireCheckoutSession(providerRef);
  } catch (error) {
    console.warn("Could not expire the old checkout", { providerRef, error });
  }
}

/**
 * Asks the gateway directly whether a checkout was paid, for when its webhook is late or lost (or cannot
 * reach a development machine). Returns the "paid" event, or null if it is not paid (yet).
 */
export async function fetchCheckoutPayment(provider: string, providerRef: string): Promise<GatewayEvent | null> {
  if (provider !== "paymongo") return null;
  const paid = await checkoutPayment(providerRef);
  return paid ? { providerRef, outcome: "paid", paymentRef: paid.paymentId, paidWith: paid.paidWith } : null;
}

/**
 * Sends money back to the card or wallet a payment came from. Returns the gateway's refund id. The key
 * makes a retried request refund only once.
 */
export async function refundGatewayPayment(input: {
  gateway: "paymongo" | "mock";
  paymentRef: string;
  amount: number;
  notes: string;
  idempotencyKey: string;
}): Promise<string> {
  if (input.gateway === "paymongo") {
    return refundPayment({
      paymentId: input.paymentRef,
      amount: input.amount,
      notes: input.notes,
      idempotencyKey: input.idempotencyKey,
    });
  }
  return `MOCK-RF-${randomBytes(5).toString("hex").toUpperCase()}`;
}

/** Whether a refund that failed may have gone through anyway: the gateway never answered, or broke while answering. */
export function refundMayHaveGoneThrough(error: unknown): boolean {
  // A 2xx here is an answer we could not read.
  if (error instanceof PaymongoError) return error.status < 400 || error.status >= 500;
  return error instanceof TypeError;
}

const mockEventSchema = z.object({
  providerRef: z.string().min(1),
  outcome: z.enum(["paid", "failed", "expired"]),
  paymentRef: z.string().min(1).nullish(),
  paidWith: z.enum(CHECKOUT_METHODS).nullish(),
});

/** MOCK ONLY: the signature the mock webhook must carry for this body. */
export function signMockWebhook(rawBody: string, secret: string): string {
  return createHmac("sha256", secret).update(rawBody).digest("hex");
}

/**
 * Checks a webhook really comes from the gateway and reads it. Returns null if the signature is
 * missing or wrong: never trust an unsigned "it was paid". "ignored" is a genuine event the website
 * does not act on (acknowledge it, do nothing).
 */
export function verifyWebhook(rawBody: string, headers: Headers): GatewayEvent | "ignored" | null {
  const secret = process.env.PAYMENT_WEBHOOK_SECRET;
  if (!secret) return null;

  const paymongoSignature = headers.get(PAYMONGO_SIGNATURE_HEADER);
  if (paymongoSignature) {
    const event = readPaymongoWebhook(rawBody, paymongoSignature, secret);
    if (!event) return null;
    return event.kind === "ignored" ? "ignored" : { providerRef: event.sessionId, outcome: "paid", paymentRef: event.paymentId, paidWith: event.paidWith };
  }

  // The mock's own webhook format, accepted only while the mock is the gateway.
  if (PAYMENT_GATEWAY !== "mock" || !SHOW_MOCK_CONTROLS) return null;
  const given = Buffer.from(headers.get(MOCK_SIGNATURE_HEADER) ?? "", "utf8");
  const expected = Buffer.from(signMockWebhook(rawBody, secret), "utf8");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  let json: unknown;
  try {
    json = JSON.parse(rawBody);
  } catch {
    return null;
  }
  const parsed = mockEventSchema.safeParse(json);
  return parsed.success ? parsed.data : null;
}
