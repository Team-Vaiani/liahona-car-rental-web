import type { Metadata } from "next";
import { content } from "@/content";
import { PaymentOptionsList } from "@/features/payment-options/components/payment-options-list";

export const metadata: Metadata = { title: content.admin.paymentOptions.title };

export default function PaymentOptionsPage() {
  return <PaymentOptionsList />;
}
