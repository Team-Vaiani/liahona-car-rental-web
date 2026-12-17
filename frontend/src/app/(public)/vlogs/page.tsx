import type { Metadata } from "next";
import { listVlogs } from "@/api/vlogs";
import { PageHeader, Section } from "@/components/ui";
import { content } from "@/content";
import { VlogPost } from "@/features/vlogs/components/vlog-post";
import { buildMetadata } from "@/lib/seo";

const t = content.vlogs;

export const metadata: Metadata = buildMetadata({ ...t.meta, path: "/vlogs" });

/** Vlogs: opens on the newest vlog, Blogspot-style; each vlog also has its own page (/vlogs/<slug>). */
export default async function VlogsPage() {
  const vlogs = await listVlogs();
  if (vlogs.length === 0) {
    return (
      <Section>
        <PageHeader title={t.eyebrow} description={t.empty} />
      </Section>
    );
  }
  return <VlogPost vlogs={vlogs} vlog={vlogs[0]} latest />;
}
