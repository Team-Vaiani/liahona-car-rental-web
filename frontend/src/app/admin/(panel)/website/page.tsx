import type { Metadata } from "next";
import { content } from "@/content";
import { WebsiteEditor } from "@/features/website/components/website-editor";

export const metadata: Metadata = { title: content.admin.website.title };

export default function WebsitePage() {
  return <WebsiteEditor />;
}
