import { useId, useState } from "react";
import { Alert, Button, Checkbox, ErrorState, FieldGroup, NewTabLink, Price, RadioGroup, Skeleton } from "@/components/ui";
import { content } from "@/content";
import { formatCurrency } from "@/lib/currency";
import type { PaymentPlan, QrMethod } from "@/lib/constants";
import { splitCancellation, splitDownPayment } from "@/lib/pricing";
import { ONLINE_PAYMENTS } from "@/lib/site";
import { phoneHref, phoneNumbers } from "@/lib/site-content";
import type { PayBookingState } from "../hooks/use-pay-booking";
import { ManualPayment } from "./manual-payment";

const t = content.booking.payment;

/** "I agree to the rental terms", with its error. Used when sending the request and when paying. */
export function TermsCheckbox({
  accepted,
  showError,
  onChange,
}: {
  accepted: boolean;
  showError: boolean;
  onChange: (accepted: boolean) => void;
}) {
  return (
    <div className="flex flex-col gap-1">
      <Checkbox
        label={
          <>
            {t.termsLead}
            <NewTabLink href="/terms">{t.termsLink}</NewTabLink>
          </>
        }
        checked={accepted}
        aria-invalid={showError && !accepted ? true : undefined}
        onChange={(e) => onChange(e.target.checked)}
      />
      {showError && !accepted && (
        <p role="alert" className="text-sm font-medium text-danger">
          {t.termsError}
        </p>
      )}
    </div>
  );
}

/**
 * The company's own QR codes (admin Payment Options): how customers pay while online payments are off, and
 * the fallback when paying online failed. The customer scans one, pays, and says so; staff confirm it.
 */
function QrFallback({ amount, payment }: { amount: number; payment: PayBookingState }) {
  const [showProofError, setShowProofError] = useState(false);
  const errorText = payment.qrError ? qrErrorFor(payment.qrError.code) : null;
  function submit() {
    setShowProofError(payment.proof === null);
    payment.payByQr();
  }

  return (
    <section aria-labelledby="qr-fallback-heading" className="flex flex-col gap-5 rounded-md border border-border p-4 md:p-6">
      <div className="flex flex-col gap-1">
        <h2 id="qr-fallback-heading" className="text-lg">
          {ONLINE_PAYMENTS ? t.qrFallback.title : t.offline.qrTitle}
        </h2>
        <p className="text-sm text-muted">{ONLINE_PAYMENTS ? t.qrFallback.description : t.offline.qrDescription}</p>
      </div>

      {payment.qrMethods.length > 1 && (
        <FieldGroup label={t.qrFallback.methodLabel}>
          <RadioGroup
            name="qr-method"
            value={payment.qrMethod ?? undefined}
            onValueChange={(value) => payment.selectQrMethod(value as QrMethod)}
            options={payment.qrMethods.map((value) => ({
              value,
              label: content.enums.paymentMethod[value],
              disabled: payment.isBusy,
            }))}
          />
        </FieldGroup>
      )}

      {payment.qrOption && (
        <ManualPayment
          option={payment.qrOption}
          amount={amount}
          reference={payment.reference.toUpperCase()}
          receiptReference={payment.manualReference}
          onReceiptReferenceChange={payment.setManualReference}
          proof={payment.proof}
          onProofChange={payment.setProof}
          proofError={showProofError && !payment.proof ? t.manual.proofRequired : undefined}
          disabled={payment.isBusy}
        />
      )}

      {errorText && (
        <Alert variant="danger" title={errorText.title}>
          {errorText.body}
        </Alert>
      )}

      <div className="flex justify-end">
        <Button size="lg" variant={ONLINE_PAYMENTS ? "outline" : "accent"} loading={payment.isSubmittingQr} disabled={payment.isBusy} onClick={submit}>
          {ONLINE_PAYMENTS ? t.qrFallback.submit : t.offline.qrSubmit}
        </Button>
      </div>
    </section>
  );
}

/**
 * The two payment choices as squares side by side: what is paid now, large, and what is left for
 * pick-up. Native radio buttons, so keyboard and screen readers work as for any radio group.
 */
function PlanSquares({
  total,
  payment,
  onChoose,
}: {
  total: number;
  payment: PayBookingState;
  onChoose: (plan: PaymentPlan) => void;
}) {
  const id = useId();
  const split = splitDownPayment(total);
  return (
    <div className="grid max-w-xl grid-cols-2 gap-3 sm:gap-4">
      {payment.plans.map((plan) => {
        const now = plan === "down_payment" ? split.downPayment : total;
        const inputId = `${id}-${plan}`;
        return (
          <label
            key={plan}
            htmlFor={inputId}
            data-surface="card"
            className="flex cursor-pointer flex-col justify-between sm:aspect-square gap-2 rounded-md border border-border-strong bg-card p-3 has-checked:border-primary has-checked:ring-2 has-checked:ring-primary has-disabled:cursor-not-allowed has-disabled:bg-surface-muted sm:p-5"
          >
            <span className="flex items-start gap-2 sm:gap-3">
              <input
                type="radio"
                id={inputId}
                name="payment-plan"
                value={plan}
                checked={payment.plan === plan}
                onChange={() => onChoose(plan)}
                disabled={payment.isBusy}
                className="mt-0.5 size-5 shrink-0 accent-primary"
              />
              <span className="text-sm font-semibold text-foreground sm:text-lg">{t.plans[plan].label}</span>
            </span>
            <span className="flex flex-col gap-1">
              <span className="text-xs text-muted sm:text-sm">{t.planTile.dueNow}</span>
              <Price amount={now} size="lg" exact />
              <span className="text-xs text-muted sm:text-sm">
                {plan === "down_payment" ? t.planTile.later(formatCurrency(split.balance)) : t.planTile.nothingLater}
              </span>
            </span>
          </label>
        );
      })}
    </div>
  );
}

/** What the Rental Terms say about cancelling, beside the choices it depends on. */
function CancellationRules({ total }: { total: number }) {
  const { fee, refund } = splitCancellation(total);
  const c = t.cancellation;
  return (
    <section aria-labelledby="cancellation-heading" className="flex flex-col gap-2 rounded-md border border-border p-4 text-sm">
      <h2 id="cancellation-heading" className="text-base">
        {c.title}
      </h2>
      <ul className="flex list-disc flex-col gap-1 pl-5">
        <li>{c.downPayment}</li>
        <li>{c.full(formatCurrency(fee), formatCurrency(refund))}</li>
        <li>{c.noShow}</li>
      </ul>
      <p>{c.balance}</p>
      <p className="text-muted">{c.note}</p>
    </section>
  );
}

/** The page's message for an error code; any code it has no specific message for shows the generic one. */
function errorFor(code: string) {
  return code in t.errors ? t.errors[code as keyof typeof t.errors] : t.errors.unknown;
}

/** The same after paying by QR code: the customer may already have sent the money, so it never says otherwise. */
function qrErrorFor(code: string) {
  return code in t.qrErrors ? t.qrErrors[code as keyof typeof t.qrErrors] : t.qrErrors.unknown;
}

/** Online payments are off and there is no QR code to scan: how to reach us to arrange the payment. */
function ContactToPay({ reference, phone }: { reference: string; phone: string }) {
  return (
    <Alert variant="info" title={t.offline.contactTitle}>
      <p>{t.offline.contactBody(reference.toUpperCase())}</p>
      <ul className="mt-2 flex flex-col gap-1">
        {phoneNumbers(phone).map((number) => (
          <li key={number}>
            <a href={phoneHref(number)} className="font-semibold underline underline-offset-4">
              {number}
            </a>
          </li>
        ))}
        <li>
          <a href={`mailto:${content.site.email}`} className="font-semibold break-all underline underline-offset-4">
            {content.site.email}
          </a>
        </li>
      </ul>
    </Alert>
  );
}

/** Choosing the down payment or paying in full, and paying, on the pay page (right after the booking request is saved). */
export function PaymentForm({ total, payment, phone }: { total: number; payment: PayBookingState; phone: string }) {
  const [accepted, setAccepted] = useState(false);
  const [showTermsError, setShowTermsError] = useState(false);
  const [showPlanError, setShowPlanError] = useState(false);

  const busy = payment.isBusy;
  const split = splitDownPayment(total);
  const amountNow = payment.plan === "down_payment" ? split.downPayment : total;

  // The QR code payment is submitted with the same terms and choice as paying online.
  function ready() {
    setShowPlanError(payment.plan === null);
    setShowTermsError(!accepted);
    return payment.plan !== null && accepted;
  }

  const errorText = payment.error ? errorFor(payment.error.code) : null;

  // Back from PayMongo: wait for the payment to be confirmed. After a while the form shows again below.
  const checking = payment.returnState === "checking";
  const waitingNotice = checking && (
    <Alert variant="info" title={t.returning.checkingTitle}>
      <span role="status">{payment.slow ? t.returning.slowBody : t.returning.checkingBody}</span>
    </Alert>
  );
  if (checking && !payment.slow) return waitingNotice;

  if (payment.options.isError) return <ErrorState onRetry={() => payment.options.refetch()} />;
  if (payment.options.isPending) {
    return (
      <div className="flex flex-col gap-3" role="status" aria-label={content.ui.loading}>
        <Skeleton className="h-20" />
        <Skeleton className="h-20" />
      </div>
    );
  }

  if (!ONLINE_PAYMENTS && payment.qrMethods.length === 0) return <ContactToPay reference={payment.reference} phone={phone} />;

  return (
    <div className="flex flex-col gap-6">
      {waitingNotice}
      {payment.returnState === "cancelled" && (
        <Alert variant="warning" title={t.returning.cancelledTitle}>
          {t.returning.cancelledBody}
        </Alert>
      )}
      {payment.returnState === "failed" && (
        <Alert variant="danger" title={t.returning.failedTitle}>
          {t.returning.failedBody}
        </Alert>
      )}
      <FieldGroup label={t.planLabel} error={showPlanError && payment.plan === null ? t.planError : undefined}>
        <PlanSquares
          total={total}
          payment={payment}
          onChoose={(plan) => {
            payment.selectPlan(plan);
            setShowPlanError(false);
          }}
        />
      </FieldGroup>

      <CancellationRules total={total} />

      {ONLINE_PAYMENTS && <p className="rounded-md bg-surface-muted p-4 text-sm">{t.gatewayNotice}</p>}

      <TermsCheckbox
        accepted={accepted}
        showError={showTermsError}
        onChange={(value) => {
          setAccepted(value);
          setShowTermsError(false);
        }}
      />

      {busy && !payment.isSubmittingQr && (
        <Alert variant="info" title={content.ui.loading}>
          {t.processing}
        </Alert>
      )}

      {errorText && (
        <Alert variant="danger" title={errorText.title}>
          {errorText.body}
        </Alert>
      )}

      {ONLINE_PAYMENTS && (
        <div className="flex justify-end pt-2">
          <Button size="lg" variant="accent" loading={busy && !payment.isSubmittingQr} onClick={() => ready() && payment.pay()}>
            {payment.plan === "down_payment"
              ? t.payDownPayment(formatCurrency(amountNow))
              : t.pay(formatCurrency(amountNow))}
          </Button>
        </div>
      )}

      {payment.showQrFallback && payment.plan && (
        <QrFallback amount={amountNow} payment={{ ...payment, payByQr: () => ready() && payment.payByQr() }} />
      )}
    </div>
  );
}
