"use client";

import { useState } from "react";
import type { RefundQuote } from "@/api/booking-admin";
import type { BookingDetails } from "@/api/bookings";
import { ApiError } from "@/api/client";
import { Alert, Button, Checkbox, FieldGroup, FormField, Input, Modal, RadioGroup, Textarea } from "@/components/ui";
import { content } from "@/content";
import type { CancellationKind } from "@/lib/constants";
import { formatCurrency } from "@/lib/currency";
import { toTimestamp, todayISO } from "@/lib/dates";
import { paymentMethodName } from "@/lib/payment-options";
import { amountOwed } from "@/lib/pricing";
import { useBookingMutations } from "../hooks/use-booking-mutations";
import { useRefundQuote } from "../hooks/use-bookings";
import { QuickReasons } from "./quick-reasons";

const t = content.admin.bookings.detail.refund;
const td = content.admin.bookings.detail.difference;
const quickReasons = content.admin.bookings.detail.quickReasons.decline;

/** The reasons that apply now. The database checks the same (booking_refund_quote). */
function kindsFor({ booking, payment }: BookingDetails): CancellationKind[] {
  const kinds: CancellationKind[] = ["customer", "company"];
  if (booking.status !== "confirmed") return kinds;
  if (toTimestamp(booking.pickupDate, booking.pickupTime) <= Date.now()) kinds.push("no_show");
  if (payment?.status === "pending" && booking.pickupDate <= todayISO()) kinds.push("balance_unpaid");
  return kinds;
}

function describe(quote: RefundQuote, byHand: boolean, payment: BookingDetails["payment"]) {
  const method = paymentMethodName(quote.method, payment?.methodName);
  const kept = quote.paid - quote.amount;
  const refund =
    quote.amount === 0
      ? t.descriptionNone
      : byHand
        ? t.descriptionByHand(formatCurrency(quote.amount), method)
        : t.description(formatCurrency(quote.amount), method);
  return kept > 0 ? `${refund} ${t.kept(formatCurrency(kept))}` : refund;
}

function RefundError({ error }: { error: Error }) {
  const code = error instanceof ApiError ? error.code : "unknown";
  // The money may already be on its way back: never suggest refunding it by hand as well.
  if (code === "refund_uncertain") return <Alert variant="danger" title={t.uncertain}>{t.uncertainHint}</Alert>;
  if (code === "refund_failed") {
    return (
      <Alert variant="danger" title={t.failed(error.message)}>
        {t.failedHint}
      </Alert>
    );
  }
  return <Alert variant="danger" title={code === "unknown" ? content.admin.common.saveError : error.message} />;
}

/**
 * Cancelling a booking that has a payment. Staff say why, which decides what goes back to the customer under
 * the Rental Terms; the database works out the amount. Mounted only while open, so it always starts afresh.
 */
export function CancelPaidBooking({ details, onClose }: { details: BookingDetails; onClose: () => void }) {
  const { booking } = details;
  const kinds = kindsFor(details);
  // Before it is confirmed, staff are nearly always declining it.
  const [kind, setKind] = useState<CancellationKind | null>(booking.status === "confirmed" ? null : "company");
  const [reason, setReason] = useState("");
  const [byHandChosen, setByHand] = useState(false);
  const [showErrors, setShowErrors] = useState(false);
  const quote = useRefundQuote(booking.id, kind);
  const { refund } = useBookingMutations();
  const byHand = byHandChosen || quote.data?.online === false;

  function submit() {
    if (!kind || !quote.data || !reason.trim()) {
      setShowErrors(true);
      return;
    }
    refund.mutate({ id: booking.id, kind, reason: reason.trim(), byHand }, { onSuccess: onClose });
  }

  return (
    <Modal
      open
      onOpenChange={(open) => !open && onClose()}
      title={t.title(booking.reference)}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            {t.keep}
          </Button>
          <Button variant="danger" loading={refund.isPending} disabled={kind !== null && !quote.data} onClick={submit}>
            {quote.data?.amount === 0 ? t.confirmNone : byHand ? t.confirmByHand : t.confirm}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <FieldGroup label={t.kindLabel} error={showErrors && !kind ? t.kindRequired : undefined}>
          <RadioGroup
            name="cancellation-kind"
            value={kind ?? undefined}
            onValueChange={(value) => {
              const next = value as CancellationKind;
              setKind(next);
              setReason(t.defaultReason[next]);
              refund.reset();
            }}
            options={kinds.map((value) => ({ value, ...t.kinds[value], disabled: refund.isPending }))}
          />
        </FieldGroup>

        {quote.data && (
          <p role="status" className="rounded-md bg-surface-muted p-3 text-sm font-medium">
            {describe(quote.data, byHand, details.payment)}
          </p>
        )}
        {quote.data && quote.data.amount > 0 && details.payment?.status === "processing" && (
          <Alert variant="warning" title={t.notChecked}>
            {t.notCheckedHint}
          </Alert>
        )}
        {quote.isError && <Alert variant="danger" title={t.quoteError} />}

        {kind === "company" && <QuickReasons reasons={quickReasons} onPick={setReason} />}
        {kind && (
          <FormField
            label={kind === "company" ? t.reasonLabel : t.noteLabel}
            required
            hint={kind === "company" ? t.reasonHint : undefined}
            error={showErrors && !reason.trim() ? t.reasonRequired : undefined}
          >
            <Textarea value={reason} onChange={(e) => setReason(e.target.value)} />
          </FormField>
        )}
        {quote.data?.online && quote.data.amount > 0 && (
          <Checkbox label={t.byHandOption} checked={byHandChosen} onChange={(e) => setByHand(e.target.checked)} />
        )}
        {refund.isError && <RefundError error={refund.error} />}
      </div>
    </Modal>
  );
}

/** Rental Terms 4.3 (d): sending money back after a no-show anyway, at the company's discretion. */
export function NoShowException({ details, onClose }: { details: BookingDetails; onClose: () => void }) {
  const { booking } = details;
  const [amountText, setAmountText] = useState("");
  const [reason, setReason] = useState("");
  const [byHandChosen, setByHand] = useState(false);
  const [showErrors, setShowErrors] = useState(false);
  const quote = useRefundQuote(booking.id, "exception");
  const { refund } = useBookingMutations();
  const byHand = byHandChosen || quote.data?.online === false;
  const paid = quote.data?.paid ?? 0;
  const amount = /^\d+$/.test(amountText.trim()) ? Number(amountText) : 0;
  const amountValid = amount >= 1 && amount <= paid;

  function submit() {
    if (!amountValid || !reason.trim()) {
      setShowErrors(true);
      return;
    }
    refund.mutate({ id: booking.id, kind: "exception", amount, reason: reason.trim(), byHand }, { onSuccess: onClose });
  }

  return (
    <Modal
      open
      onOpenChange={(open) => !open && onClose()}
      title={t.exceptionTitle(booking.reference)}
      description={quote.data ? t.exceptionDescription(formatCurrency(paid)) : undefined}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            {content.admin.common.cancel}
          </Button>
          <Button loading={refund.isPending} disabled={!quote.data} onClick={submit}>
            {t.exceptionConfirm}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <FormField
          label={t.exceptionAmount}
          required
          error={showErrors && !amountValid ? t.exceptionAmountError(formatCurrency(paid)) : undefined}
        >
          <Input inputMode="numeric" value={amountText} onChange={(e) => setAmountText(e.target.value)} />
        </FormField>
        <FormField label={t.noteLabel} required error={showErrors && !reason.trim() ? t.reasonRequired : undefined}>
          <Textarea value={reason} onChange={(e) => setReason(e.target.value)} />
        </FormField>
        {quote.data && !quote.data.online ? (
          <p className="text-sm text-muted">{t.exceptionByHand}</p>
        ) : (
          <Checkbox label={t.byHandOption} checked={byHandChosen} onChange={(e) => setByHand(e.target.checked)} />
        )}
        {quote.isError && <Alert variant="danger" title={t.quoteError} />}
        {refund.isError && <RefundError error={refund.error} />}
      </div>
    </Modal>
  );
}

/** A change made a paid booking cheaper: what was paid above the new price goes back, and the booking goes on. */
export function RefundDifference({ details, onClose }: { details: BookingDetails; onClose: () => void }) {
  const { booking, payment } = details;
  const [byHandChosen, setByHand] = useState(false);
  const quote = useRefundQuote(booking.id, "difference");
  const { refund } = useBookingMutations();
  const byHand = byHandChosen || quote.data?.online === false;
  const amount = quote.data?.amount ?? -amountOwed(booking, payment);
  const formatted = formatCurrency(amount);

  return (
    <Modal
      open
      onOpenChange={(open) => !open && onClose()}
      title={td.title(formatted)}
      description={
        quote.data &&
        (byHand ? td.descriptionByHand(formatted) : td.description(formatted, paymentMethodName(quote.data.method, payment?.methodName)))
      }
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            {content.admin.common.cancel}
          </Button>
          <Button
            loading={refund.isPending}
            disabled={!quote.data}
            onClick={() =>
              refund.mutate({ id: booking.id, kind: "difference", amount, reason: td.reason, byHand }, { onSuccess: onClose })
            }
          >
            {byHand ? td.confirmByHand : td.confirm}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {quote.data?.online && (
          <Checkbox label={t.byHandOption} checked={byHandChosen} onChange={(e) => setByHand(e.target.checked)} />
        )}
        {quote.isError && <Alert variant="danger" title={t.quoteError} />}
        {refund.isError && <RefundError error={refund.error} />}
      </div>
    </Modal>
  );
}
