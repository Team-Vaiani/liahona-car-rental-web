import { QR_METHODS, type PaymentPlan, type QrMethod } from "./constants";

/**
 * What the pay page offers, from the admin Payment Options page. Used by the pay page and by the
 * payment server (src/app/api/payments), so a choice switched off can never be paid with.
 *
 * The customer only chooses how much to pay now: the down payment (the rest later) or the full total.
 * They pay it on PayMongo's checkout page (card, GCash or Maya, chosen there). If that page cannot be
 * used, they can pay by scanning one of the company's own QR codes instead, and staff check the payment
 * by hand.
 */

type OptionState = { method: string; enabled: boolean; qrImageUrl: string | null };

/** The payment choices to show, in order. Paying in full is always offered; the down payment while switched on. */
export function offeredPlans(options: readonly OptionState[]): PaymentPlan[] {
  const downPayment = options.some((option) => option.method === "pay_at_pickup" && option.enabled);
  return downPayment ? ["down_payment", "full"] : ["full"];
}

/** The company's own QR codes a customer can pay by instead of PayMongo: switched on, with a picture uploaded. */
export function qrFallbackMethods(options: readonly OptionState[]): QrMethod[] {
  return QR_METHODS.filter((method) =>
    options.some((option) => option.method === method && option.enabled && option.qrImageUrl !== null),
  );
}
