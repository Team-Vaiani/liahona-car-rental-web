import type { Metadata } from "next";
import { content } from "@/content";
import { ChangePasswordForm } from "@/features/auth/components/change-password-form";

const t = content.admin.account;

export const metadata: Metadata = { title: t.title };

/** The signed-in staff member's own account. Every staff member can open it (src/lib/permissions.ts). */
export default function AccountPage() {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <h1>{t.title}</h1>
        <p className="max-w-narrow text-lg text-muted">{t.description}</p>
      </div>
      <ChangePasswordForm />
    </div>
  );
}
