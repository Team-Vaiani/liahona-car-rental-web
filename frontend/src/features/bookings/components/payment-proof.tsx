import { useState } from "react";
import { Modal } from "@/components/ui";
import { content } from "@/content";

const t = content.admin.bookings.detail.markPaidInFull;

/** The customer's screenshot of a payment by QR code. Opens larger in a dialog, to read the amount and reference. */
export function PaymentProof({ url }: { url: string }) {
  const [viewing, setViewing] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setViewing(true)} className="flex w-full flex-col gap-2 rounded-md text-left">
        <span className="block h-48 w-full overflow-hidden rounded-md border border-border bg-surface-muted">
          {/* eslint-disable-next-line @next/next/no-img-element -- a private, short-lived link */}
          <img src={url} alt="" className="size-full object-contain" />
        </span>
        <span className="text-sm font-medium underline underline-offset-4">{t.viewProof}</span>
      </button>
      <Modal open={viewing} onOpenChange={setViewing} title={t.proof} size="lg">
        {/* eslint-disable-next-line @next/next/no-img-element -- a private, short-lived link */}
        <img src={url} alt={t.proof} className="max-h-[70vh] w-full rounded-md object-contain" />
      </Modal>
    </>
  );
}
