"use client";

import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { checkPayment, getOwnBooking, payForBooking, type PayForBookingInput, type PayForBookingResult } from "@/api/bookings";
import { ApiError } from "@/api/client";
import { ownBookingsKey } from "@/features/account/hooks/use-account";
import { usePaymentOptions } from "@/features/payment-options/hooks/use-payment-options";
import type { PaymentPlan, QrMethod } from "@/lib/constants";
import { offeredPlans, qrFallbackMethods } from "@/lib/payment-options";
import { ONLINE_PAYMENTS } from "@/lib/site";
import type { UploadedDocument } from "@/types";
import { confirmationPath } from "../steps";

/** How often the pay page asks whether the payment has arrived, once the customer is back from PayMongo. */
const PAYMENT_POLL_MS = 2500;
/** After this long without a confirmation, the page says so (and keeps waiting). */
const SLOW_AFTER_MS = 20_000;

/** Errors after which paying online again would not help: no QR code fallback for these. */
const FINAL_ERRORS = ["not_payable", "payment_overdue"];

/**
 * The pay page: choose the down payment (the rest later) or paying in full, then pay.
 *
 * It is paid on PayMongo's checkout page (card, GCash or Maya, picked there): "Pay" sends the customer
 * there, and PayMongo sends them back to this page with `returned.session`. The page then waits until
 * the payment is recorded (the webhook, or the server asking PayMongo) and moves on to the booking.
 *
 * The fallback: when PayMongo's page cannot be opened or the payment did not go through, the page offers
 * the company's own QR codes (admin Payment Options). The customer scans one, pays, and submits it for
 * approval; staff check the payment by hand ("reported").
 */
export function usePayBooking(
  reference: string,
  email: string,
  returned: { session: string | null; cancelled: boolean } = { session: null, cancelled: false },
) {
  const router = useRouter();
  const queryClient = useQueryClient();

  const options = usePaymentOptions();
  const plans = options.data ? offeredPlans(options.data) : [];
  const qrMethods = options.data ? qrFallbackMethods(options.data) : [];

  // Nothing is chosen until the customer picks (and nothing if theirs is switched off meanwhile).
  const [chosenPlan, setPlan] = useState<PaymentPlan | null>(null);
  const plan: PaymentPlan | null = chosenPlan && plans.includes(chosenPlan) ? chosenPlan : null;
  const [chosenQrMethod, setQrMethod] = useState<QrMethod | null>(null);
  const qrMethod: QrMethod | null =
    chosenQrMethod && qrMethods.includes(chosenQrMethod) ? chosenQrMethod : (qrMethods[0] ?? null);
  const qrOption = (qrMethod && options.data?.find((option) => option.method === qrMethod)) || null;
  /** Paid by QR code: the reference number on the customer's receipt (optional). */
  const [manualReference, setManualReference] = useState("");
  /** Paid by QR code: the customer's screenshot of the payment. */
  const [proof, setProof] = useState<UploadedDocument | null>(null);

  function refreshBooking() {
    queryClient.invalidateQueries({ queryKey: ["booking", reference.toUpperCase()] });
    queryClient.invalidateQueries({ queryKey: ["booking", reference] });
    queryClient.invalidateQueries({ queryKey: ownBookingsKey });
  }

  /** Paying on PayMongo's page. */
  const online = useMutation({
    mutationFn: payForBooking,
    onSuccess: (result) => {
      // Off to PayMongo's page (or the demo's stand-in). It sends the customer back here.
      if (result.status === "redirect") window.location.assign(result.url);
    },
  });
  /** The fallback: paid by the company's QR code, submitted for staff to approve. */
  const byQr = useMutation({
    mutationFn: async (input: PayForBookingInput): Promise<PayForBookingResult> => {
      try {
        return await payForBooking(input);
      } catch (error) {
        // The answer can be lost after the payment was saved. Then it was sent, and must not be sent again.
        const now = await getOwnBooking(reference, email).catch(() => null);
        if (now?.payment?.status === "processing") return { status: "reported", booking: now.booking };
        throw error;
      }
    },
    onSuccess: (result) => {
      if (result.status === "reported") refreshBooking();
    },
  });

  // Back from the checkout page: wait for the payment to be recorded.
  const waiting = returned.session !== null && !returned.cancelled;
  const check = useQuery({
    queryKey: ["payment", returned.session],
    queryFn: () => checkPayment(returned.session!, reference, email),
    enabled: waiting,
    // Keep asking while it is unpaid: a webhook can take a little while.
    refetchInterval: (query) => {
      const status = query.state.data?.status;
      return status === "paid" || status === "failed" || status === "expired" ? false : PAYMENT_POLL_MS;
    },
  });
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(() => setSlow(true), SLOW_AFTER_MS);
    return () => clearTimeout(timer);
  }, [waiting]);

  const paidBooking = check.data?.status === "paid" ? check.data.booking : null;
  useEffect(() => {
    if (!paidBooking) return;
    refreshBooking();
    router.push(confirmationPath(paidBooking.reference));
    // Runs once per paid booking; refreshBooking only clears caches.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paidBooking?.reference]);

  // A lost connection or a server error says nothing about the payment: keep asking. Only a refusal is final.
  const refused = check.error instanceof ApiError && check.error.status >= 400 && check.error.status < 500;
  /** Back from the checkout page: still confirming, or what went wrong (nothing was charged). */
  const checkFailed = check.data?.status === "failed" || check.data?.status === "expired" || refused;
  const returnState: "checking" | "cancelled" | "failed" | null = returned.cancelled
    ? "cancelled"
    : waiting
      ? checkFailed
        ? "failed"
        : "checking"
      : null;

  const asApiError = (error: Error | null) => (error ? (error instanceof ApiError ? error : new ApiError("Unknown")) : null);
  const error = asApiError(online.error);
  /** PayMongo's page could not be opened, or the customer came back without paying: offer the QR codes. */
  const onlineFailed =
    returnState === "cancelled" || returnState === "failed" || (error !== null && !FINAL_ERRORS.includes(error.code));

  return {
    /** The payment options: loading, failed, or loaded. */
    options,
    /** The choices offered: the down payment (when switched on in Payment Options) and paying in full. */
    plans,
    reference,
    /** The chosen choice, or null until the customer picks one. */
    plan,
    /** Picking another choice clears a failed attempt so the customer can try again. */
    selectPlan: (next: PaymentPlan) => {
      setPlan(next);
      online.reset();
      byQr.reset();
    },
    /** The company's QR codes, offered once paying online has failed or while it is off (none uploaded: not offered). */
    qrMethods,
    showQrFallback: (onlineFailed || !ONLINE_PAYMENTS) && qrMethods.length > 0,
    qrMethod,
    selectQrMethod: (next: QrMethod) => {
      setQrMethod(next);
      byQr.reset();
    },
    /** The chosen QR code (its picture and instructions), or null. */
    qrOption,
    manualReference,
    setManualReference,
    proof,
    setProof,
    /** Paid by QR code: the customer said they paid. Staff check the payment. */
    reported: byQr.data?.status === "reported",
    /** Stays true while the page moves on to the checkout page. */
    isBusy: online.isPending || online.data?.status === "redirect" || byQr.isPending,
    isSubmittingQr: byQr.isPending,
    /** Back from the checkout page (see returnState); null otherwise. */
    returnState,
    /** Back from the checkout page and still no confirmation after a while. */
    slow,
    /** Why the payment could not be started (nothing was charged), or null. */
    error,
    /** Why the QR code payment could not be submitted, or null. */
    qrError: asApiError(byQr.error),
    pay: () => {
      if (plan) online.mutate({ reference, email, plan });
    },
    payByQr: () => {
      if (plan && qrMethod && proof)
        byQr.mutate({ reference, email, plan, qrMethod, manualReference: manualReference.trim() || undefined, proof: proof.dataUrl });
    },
  };
}

export type PayBookingState = ReturnType<typeof usePayBooking>;
