import type { Metadata } from "next";
import Link from "next/link";
import { Button, ButtonArrow, CompassStar, Container } from "@/components/ui";
import { content } from "@/content";
import { buildMetadata } from "@/lib/seo";

const t = content.tours;

export const metadata: Metadata = buildMetadata({ ...t.meta, path: "/tours" });

/**
 * Tours: no listings. Every Liahona tour is planned around the guest, so the page is one invitation and one
 * button, which opens the contact form with a tour request already started (/contact?tour=1).
 */
export default function ToursPage() {
  return (
    <section
      aria-labelledby="tours-heading"
      className="hero-brand relative isolate flex min-h-[80svh] items-center overflow-hidden py-section md:py-section-lg"
    >
      <div aria-hidden="true" className="pointer-events-none absolute top-1/2 left-1/2 -z-10 w-3xl -translate-x-1/2 -translate-y-1/2 opacity-20">
        <CompassStar className="compass-turn w-full" lightClassName="fill-hero-gold" shadeClassName="fill-hero-ink/40" />
      </div>
      <Container size="narrow" className="flex flex-col items-center gap-8 text-center">
        <CompassStar className="size-12" lightClassName="fill-hero-gold" shadeClassName="fill-hero-ink" />
        <p className="eyebrow text-hero-gold">{t.eyebrow}</p>
        <h1 id="tours-heading" className="text-display text-hero-ink">
          {t.title}
        </h1>
        <Button asChild size="lg" variant="accent" className="hover:shadow-lg motion-safe:hover:-translate-y-0.5">
          <Link href="/contact?tour=1">
            {t.button}
            <ButtonArrow />
          </Link>
        </Button>
      </Container>
    </section>
  );
}
