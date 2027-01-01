import { FormField, Select } from "@/components/ui";
import { content } from "@/content";
import { usePaymentOptions } from "@/features/payment-options/hooks/use-payment-options";
import { ONLINE_PAYMENT_METHODS, type OnlinePaymentMethod } from "@/lib/constants";

/** How a booking was paid. `name`: of a QR code the company added itself (method "other"), otherwise null. */
export interface PaidWith {
  method: OnlinePaymentMethod;
  name: string | null;
}

/** Marks the values of the company's own QR codes, which are told apart by their name. */
const OWN = "other:";

/** "How was it paid?" when staff record a payment: the built-in methods, and the QR codes the company added itself. */
export function PaidWithField({ value, onChange }: { value: PaidWith; onChange: (value: PaidWith) => void }) {
  const options = usePaymentOptions();
  const names = (options.data ?? []).filter((option) => option.method === "other").map((option) => option.name);
  // What the customer paid with stays in the list, also when its QR code was renamed or deleted since.
  if (value.name && !names.includes(value.name)) names.push(value.name);

  return (
    <FormField label={content.admin.bookings.detail.markPaidInFull.methodLabel}>
      <Select
        value={value.name ? OWN + value.name : value.method}
        onChange={(event) => {
          const next = event.target.value;
          onChange(
            next.startsWith(OWN)
              ? { method: "other", name: next.slice(OWN.length) }
              : { method: next as OnlinePaymentMethod, name: null },
          );
        }}
      >
        {ONLINE_PAYMENT_METHODS.filter((method) => method !== "other").map((method) => (
          <option key={method} value={method}>
            {content.enums.paymentMethod[method]}
          </option>
        ))}
        {names.map((name) => (
          <option key={name} value={OWN + name}>
            {name}
          </option>
        ))}
      </Select>
    </FormField>
  );
}
