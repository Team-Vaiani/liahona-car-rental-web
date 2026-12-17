import type { Metadata } from "next";
import { content } from "@/content";
import { ForgotPasswordForm } from "@/features/auth/components/forgot-password-form";

export const metadata: Metadata = { title: content.admin.forgotPassword.title };

export default function ForgotPasswordPage() {
  return (
    <main id="main-content" className="flex min-h-screen items-center justify-center bg-background p-gutter">
      <ForgotPasswordForm />
    </main>
  );
}
