import type { Metadata } from "next";
import { Suspense } from "react";
import { content } from "@/content";
import { SetPasswordForm } from "@/features/auth/components/set-password-form";

export const metadata: Metadata = { title: content.admin.setPassword.title };

export default function SetPasswordPage() {
  return (
    <main id="main-content" className="flex min-h-screen items-center justify-center bg-background p-gutter">
      {/* The form reads ?reason= from the address, which needs a Suspense boundary. */}
      <Suspense fallback={null}>
        <SetPasswordForm />
      </Suspense>
    </main>
  );
}
