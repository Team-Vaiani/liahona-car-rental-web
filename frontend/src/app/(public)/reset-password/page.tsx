import type { Metadata } from "next";
import { Section } from "@/components/ui";
import { content } from "@/content";
import { ResetPasswordForm } from "@/features/account/components/reset-password-form";
import { buildMetadata } from "@/lib/seo";

export const metadata: Metadata = {
  ...buildMetadata({ ...content.account.resetPassword.meta, path: "/reset-password" }),
  robots: { index: false },
};

export default function ResetPasswordPage() {
  return (
    <Section>
      <div className="flex justify-center">
        <ResetPasswordForm />
      </div>
    </Section>
  );
}
