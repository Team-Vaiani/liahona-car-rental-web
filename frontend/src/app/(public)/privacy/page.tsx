import type { Metadata } from "next";
import { getSiteContent } from "@/api/site-content-cache";
import { LegalDocument } from "@/components/sections/legal-document";
import { content } from "@/content";
import { buildMetadata } from "@/lib/seo";

const t = content.legal.privacy;

export async function generateMetadata(): Promise<Metadata> {
  const site = await getSiteContent();
  return buildMetadata({ ...t.meta, title: site.privacy.title || t.meta.title, path: "/privacy" });
}

/** The text is set in the Website editor; until then it is the built-in placeholder. */
export default async function PrivacyPage() {
  const site = await getSiteContent();
  const page = site.privacy;
  return <LegalDocument title={page.title} subtitle={page.subtitle} html={page.body} placeholder={!site.edited.privacy} />;
}
