import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";

/**
 * SERVER ONLY. The PayMongo API: its hosted checkout page (cards, GCash, Maya), and refunds.
 * Only src/api/payments.ts calls this; see there for the payment flow.
 *
 * - A payment starts as a Checkout Session (cs_…): PayMongo's own page where the customer pays, then
 *   is sent back to the website. Card details never reach the website.
 * - Once paid, the session has a Payment (pay_…), which is what a refund names.
 * - Amounts are in centavos: PHP 100.00 is 10000.
 * - Test keys (sk_test_…) make test payments only; PayMongo's test page shows test cards and lets
 *   e-wallet payments be approved or failed.
 *
 * Docs: https://docs.paymongo.com/reference/create-a-checkout (checkout sessions),
 * https://docs.paymongo.com/docs/payment-acceptance-refunds (refunds),
 * https://docs.paymongo.com/docs/developer-tools-webhooks-events (events).
 */

const API = "https://api.paymongo.com/v1";

/** The header PayMongo signs its webhooks in: "t=<timestamp>,te=<test signature>,li=<live signature>". */
export const PAYMONGO_SIGNATURE_HEADER = "paymongo-signature";

/** PayMongo's names for the methods the website offers through it (src/lib/constants.ts, GATEWAY_METHODS). */
export const PAYMONGO_METHOD_TYPES = { card: "card", gcash: "gcash", maya: "paymaya", qrph: "qrph" } as const;
export type PaymongoMethod = keyof typeof PAYMONGO_METHOD_TYPES;

/** The website's name for the method a checkout was paid with (PayMongo's "paymaya" is "maya"), or null. */
function methodPaidWith(attributes: CheckoutAttributes | undefined): PaymongoMethod | null {
  const paid = attributes?.payments?.find((payment) => payment.attributes.status === "paid");
  const used = attributes?.payment_method_used ?? paid?.attributes.source?.type ?? null;
  const match = Object.entries(PAYMONGO_METHOD_TYPES).find(([, type]) => type === used);
  return match ? (match[0] as PaymongoMethod) : null;
}

function secretKey(): string {
  const key = process.env.PAYMONGO_SECRET_KEY;
  if (!key) throw new Error("PAYMONGO_SECRET_KEY is not set (see frontend/README.md, section 6).");
  return key;
}

/** Live keys start with sk_live_, test keys with sk_test_. */
function isLiveMode(): boolean {
  return secretKey().startsWith("sk_live_");
}

/** PayMongo answered with an error. (No answer at all is fetch's own TypeError.) */
export class PaymongoError extends Error {
  constructor(
    message: string,
    public readonly status: number,
  ) {
    super(message);
    this.name = "PaymongoError";
  }
}

interface PaymongoResource<Attributes> {
  data: { id: string; type: string; attributes: Attributes };
}

/** A payment inside a checkout session. */
interface PaymentObject {
  id: string;
  attributes: { status: string; amount: number; source?: { type?: string } | null };
}

interface CheckoutAttributes {
  checkout_url: string;
  status: string;
  payments?: PaymentObject[];
  /** How the customer paid, once paid ("card", "gcash", "paymaya", …). */
  payment_method_used?: string | null;
}

async function request<Attributes>(
  method: "GET" | "POST",
  path: string,
  attributes?: Record<string, unknown>,
  idempotencyKey: string = randomUUID(),
): Promise<PaymongoResource<Attributes>> {
  const response = await fetch(`${API}${path}`, {
    method,
    headers: {
      Authorization: `Basic ${Buffer.from(`${secretKey()}:`).toString("base64")}`,
      Accept: "application/json",
      ...(method === "POST" ? { "Content-Type": "application/json", "Idempotency-Key": idempotencyKey } : {}),
    },
    body: attributes ? JSON.stringify({ data: { attributes } }) : undefined,
    cache: "no-store",
  });
  const json = (await response.json().catch(() => null)) as
    | (PaymongoResource<Attributes> & { errors?: { code?: string; detail?: string }[] })
    | null;
  if (!response.ok || !json?.data) {
    const detail = json?.errors?.map((error) => error.detail ?? error.code).join("; ") ?? "no details";
    throw new PaymongoError(`PayMongo ${method} ${path} failed (${response.status}): ${detail}`, response.status);
  }
  return json;
}

export interface PaymongoCheckout {
  /** The Checkout Session id (cs_…). */
  id: string;
  /** PayMongo's page where the customer pays. */
  checkoutUrl: string;
}

/**
 * Creates a checkout page that charges exactly `amount` pesos, then returns to the website. The customer
 * picks one of `methods` on it.
 */
export async function createCheckoutSession(input: {
  amount: number;
  methods: readonly PaymongoMethod[];
  /** What the customer sees on the page and in their wallet history. */
  name: string;
  description: string;
  reference: string;
  customer: { name: string; email: string; phone: string };
  successUrl: string;
  cancelUrl: string;
  metadata: Record<string, string>;
}): Promise<PaymongoCheckout> {
  const session = await request<CheckoutAttributes>("POST", "/checkout_sessions", {
    line_items: [{ name: input.name, amount: input.amount * 100, currency: "PHP", quantity: 1 }],
    payment_method_types: input.methods.map((method) => PAYMONGO_METHOD_TYPES[method]),
    description: input.description,
    reference_number: input.reference,
    billing: input.customer,
    success_url: input.successUrl,
    cancel_url: input.cancelUrl,
    send_email_receipt: false,
    show_description: true,
    show_line_items: true,
    metadata: input.metadata,
  });
  return { id: session.data.id, checkoutUrl: session.data.attributes.checkout_url };
}

/**
 * The paid payment's id (pay_…) and how it was paid, if the checkout session has been paid, or null.
 */
export async function checkoutPayment(sessionId: string): Promise<{ paymentId: string; paidWith: PaymongoMethod | null } | null> {
  const session = await request<CheckoutAttributes>("GET", `/checkout_sessions/${encodeURIComponent(sessionId)}`);
  const paymentId = session.data.attributes.payments?.find((payment) => payment.attributes.status === "paid")?.id;
  return paymentId ? { paymentId, paidWith: methodPaidWith(session.data.attributes) } : null;
}

/** Stops a checkout session from being paid (a newer one replaced it). */
export async function expireCheckoutSession(sessionId: string): Promise<void> {
  await request("POST", `/checkout_sessions/${encodeURIComponent(sessionId)}/expire`);
}

/**
 * Refunds `amount` pesos of a payment to the card or wallet it came from. Returns the refund's id.
 * The idempotency key makes a retried request refund only once.
 */
export async function refundPayment(input: {
  paymentId: string;
  amount: number;
  notes: string;
  idempotencyKey: string;
}): Promise<string> {
  const refund = await request(
    "POST",
    "/refunds",
    { payment_id: input.paymentId, amount: input.amount * 100, reason: "others", notes: input.notes.slice(0, 255) },
    input.idempotencyKey,
  );
  return refund.data.id;
}

export type PaymongoEvent =
  | { kind: "paid"; sessionId: string; paymentId: string | null; paidWith: PaymongoMethod | null }
  /** Genuine, but not one the website acts on: acknowledge it and do nothing. */
  | { kind: "ignored"; type: string };

/**
 * Checks the Paymongo-Signature header against the raw body and reads the event. Returns null if the
 * signature is wrong or missing, or the event is for the other mode (a test event never confirms a
 * live booking).
 *
 * The signature is HMAC-SHA256 of "<t>.<raw body>" with the webhook's secret key, compared with `li`
 * (live) or `te` (test). The timestamp is not checked for age: a replayed genuine event changes nothing,
 * since recording a payment is idempotent.
 */
export function readPaymongoWebhook(rawBody: string, header: string, webhookSecret: string): PaymongoEvent | null {
  const parts = Object.fromEntries(
    header.split(",").map((part) => {
      const at = part.indexOf("=");
      return [part.slice(0, at).trim(), part.slice(at + 1).trim()];
    }),
  ) as Record<string, string | undefined>;
  if (!parts.t) return null;
  const live = isLiveMode();
  const given = Buffer.from((live ? parts.li : parts.te) ?? "", "utf8");
  const expected = Buffer.from(createHmac("sha256", webhookSecret).update(`${parts.t}.${rawBody}`).digest("hex"), "utf8");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;

  let event: {
    data?: {
      attributes?: { type?: string; livemode?: boolean; data?: { id?: string; type?: string; attributes?: CheckoutAttributes } };
    };
  };
  try {
    event = JSON.parse(rawBody);
  } catch {
    return null;
  }
  const attributes = event.data?.attributes;
  if (!attributes?.type || attributes.livemode !== live) return null;

  const resource = attributes.data;
  if (attributes.type !== "checkout_session.payment.paid" || resource?.type !== "checkout_session" || !resource.id) {
    return { kind: "ignored", type: attributes.type };
  }
  const paymentId = resource.attributes?.payments?.find((payment) => payment.attributes.status === "paid")?.id ?? null;
  return { kind: "paid", sessionId: resource.id, paymentId, paidWith: methodPaidWith(resource.attributes) };
}
