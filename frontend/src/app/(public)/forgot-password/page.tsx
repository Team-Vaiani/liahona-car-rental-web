import type { Metadata } from "next";
import { Suspense } from "react";
import { Section } from "@/components/ui";
import { content } from "@/content";
import { CustomerForgotPasswordForm } from "@/features/account/components/forgot-password-form";
import { buildMetadata } from "@/lib/seo";

export const metadata: Metadata = {
  ...buildMetadata({ ...content.account.forgotPassword.meta, path: "/forgot-password" }),
  robots: { index: false },
};

export default function CustomerForgotPasswordPage() {
  return (
    <Section>
      {/* The form reads ?email= from the address, which needs a Suspense boundary. */}
      <div className="flex justify-center">
        <Suspense fallback={null}>
          <CustomerForgotPasswordForm />
        </Suspense>
      </div>
    </Section>
  );
}
