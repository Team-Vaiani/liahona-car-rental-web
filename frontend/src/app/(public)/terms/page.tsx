import type { Metadata } from "next";
import { getSiteContent } from "@/api/site-content-cache";
import { LegalDocument } from "@/components/sections/legal-document";
import { content } from "@/content";
import { buildMetadata } from "@/lib/seo";

const t = content.legal.terms;

export async function generateMetadata(): Promise<Metadata> {
  const site = await getSiteContent();
  return buildMetadata({ ...t.meta, title: site.terms.title || t.meta.title, path: "/terms" });
}

/** The text is set in the Website editor; until then it is the built-in placeholder. */
export default async function TermsPage() {
  const site = await getSiteContent();
  const page = site.terms;
  return <LegalDocument title={page.title} subtitle={page.subtitle} html={page.body} placeholder={!site.edited.terms} />;
}
