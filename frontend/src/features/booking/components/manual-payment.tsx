import { FormField, Input, Price } from "@/components/ui";
import { content } from "@/content";
import { formatCurrency } from "@/lib/currency";
import type { PaymentOption, UploadedDocument } from "@/types";
import { DocumentUpload } from "./document-upload";

const t = content.booking.payment.manual;

/**
 * Paying by hand with the company's own QR code (set on the admin Payment options page): the code to
 * scan, the amount, the company's instructions, the screenshot of the payment, and its reference number. Staff
 * confirm the booking once they see the money arrive.
 */
export function ManualPayment({
  option,
  amount,
  reference,
  receiptReference,
  onReceiptReferenceChange,
  proof,
  onProofChange,
  proofError,
  disabled,
}: {
  option: PaymentOption;
  amount: number;
  reference: string;
  receiptReference: string;
  onReceiptReferenceChange: (value: string) => void;
  /** The screenshot of the payment. */
  proof: UploadedDocument | null;
  onProofChange: (value: UploadedDocument | null) => void;
  proofError?: string;
  disabled: boolean;
}) {
  const wallet = content.enums.paymentMethod[option.method];

  return (
    <section aria-labelledby="manual-payment-heading" className="flex flex-col gap-5 rounded-md border border-border p-4 md:p-6">
      <h2 id="manual-payment-heading" className="text-lg">
        {t.title(wallet)}
      </h2>

      <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-start">
        {/* eslint-disable-next-line @next/next/no-img-element -- the company's own picture, shown exactly as uploaded */}
        <img
          src={option.qrImageUrl!}
          alt={t.imageAlt(wallet)}
          className="size-64 shrink-0 rounded-md border border-border bg-card object-contain"
        />
        <div className="flex min-w-0 flex-col gap-3">
          <div className="flex flex-col gap-1">
            <span className="text-sm text-muted">{t.amountLabel}</span>
            <Price amount={amount} size="lg" exact />
          </div>
          {option.instructions && <p className="text-sm whitespace-pre-wrap">{option.instructions}</p>}
          <ol className="list-decimal pl-5 text-sm">
            {t.steps(wallet, formatCurrency(amount), reference).map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
        </div>
      </div>

      <DocumentUpload label={t.proofLabel} hint={t.proofHint} value={proof} onChange={onProofChange} error={proofError} />

      <FormField label={t.receiptLabel} hint={t.receiptHint}>
        <Input
          value={receiptReference}
          maxLength={100}
          autoComplete="off"
          disabled={disabled}
          onChange={(event) => onReceiptReferenceChange(event.target.value)}
        />
      </FormField>

      <p className="rounded-md bg-surface-muted p-4 text-sm">{t.notice}</p>
    </section>
  );
}
