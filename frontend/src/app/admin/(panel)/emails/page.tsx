import type { Metadata } from "next";
import { content } from "@/content";
import { EmailPreview } from "@/features/emails/components/email-preview";
import { SentEmails } from "@/features/emails/components/sent-emails";

export const metadata: Metadata = { title: content.admin.emails.title };

export default function EmailsPage() {
  return (
    <div className="flex flex-col gap-10">
      <EmailPreview />
      <SentEmails />
    </div>
  );
}
