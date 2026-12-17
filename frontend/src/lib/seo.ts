import type { Metadata } from "next";
import { content } from "@/content";

/**
 * The picture shown when a link to the site is shared (Facebook, Messenger, WhatsApp, Viber, X): the square logo,
 * as supplied. /brand/logo-square serves the one set on Website editor → Branding (or the built-in
 * public/images/brand/logo-square.png), so its size is not known here. A page that sets its own `openGraph` replaces the
 * parent's whole, so each one lists it again.
 */
export const shareImage = { url: "/brand/logo-square", alt: content.site.name };

interface PageMeta {
  title: string;
  description: string;
  /** Path starting with "/", used for the canonical link and Open Graph URL. */
  path: string;
}

/** One place to build a page's title, description, canonical link and Open Graph tags. */
export function buildMetadata({ title, description, path }: PageMeta): Metadata {
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: {
      type: "website",
      siteName: content.site.name,
      locale: content.seo.locale,
      title: `${title} | ${content.site.name}`,
      description,
      url: path,
      images: [shareImage],
    },
  };
}
