import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { listVlogs } from "@/api/vlogs";
import { content } from "@/content";
import { VlogPost } from "@/features/vlogs/components/vlog-post";
import { buildMetadata } from "@/lib/seo";

type Props = { params: Promise<{ slug: string }> };

/** Pre-builds every vlog's page; one added later is built when first asked for. */
export async function generateStaticParams() {
  return (await listVlogs()).map((vlog) => ({ slug: vlog.slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const vlog = (await listVlogs()).find((item) => item.slug === slug);
  if (!vlog) return { title: content.vlogs.notFoundTitle };
  return buildMetadata({ title: vlog.title, description: vlog.description[0] ?? content.vlogs.meta.description, path: `/vlogs/${vlog.slug}` });
}

/** One vlog's own page. */
export default async function VlogPage({ params }: Props) {
  const { slug } = await params;
  const vlogs = await listVlogs();
  const vlog = vlogs.find((item) => item.slug === slug);
  if (!vlog) notFound();
  return <VlogPost vlogs={vlogs} vlog={vlog} latest={vlog.slug === vlogs[0].slug} />;
}
