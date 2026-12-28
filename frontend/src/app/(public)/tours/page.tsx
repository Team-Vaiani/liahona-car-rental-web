import type { Metadata } from "next";
import { listTours } from "@/api/tours";
import { CtaBanner } from "@/components/sections/cta-banner";
import { CompassStar, Container, Section } from "@/components/ui";
import { content } from "@/content";
import { compassTour } from "@/features/tours/compass/places";
import { TOUR_LIST_ID, tourAnchor } from "@/features/tours/links";
import { TourCard } from "@/features/tours/tour-card";
import { ToursJourney } from "@/features/tours/tours-journey";
import { cn } from "@/lib/cn";
import { buildMetadata } from "@/lib/seo";

const t = content.tours;

export const metadata: Metadata = buildMetadata({ ...t.meta, path: "/tours" });

/**
 * Tours: the tours staff list in Website editor → Tours. The compass opens the page and points the way to each one
 * as the visitor scrolls; the full list follows. Nothing is booked here: each tour's button opens the
 * contact form with that tour filled in (/contact?tour=<slug>), and the closing banner asks for any other route.
 */
export default async function ToursPage() {
  const tours = await listTours();
  return (
    <>
      {tours.length > 0 ? (
        <ToursJourney tours={tours.map(compassTour)} />
      ) : (
        <section aria-labelledby="tours-heading" className="hero-brand relative isolate overflow-hidden py-16 md:py-24">
          <div aria-hidden="true" className="pointer-events-none absolute top-1/2 -right-40 -z-10 w-2xl -translate-y-1/2 opacity-20 md:-right-20">
            <CompassStar className="compass-turn w-full" lightClassName="fill-hero-gold" shadeClassName="fill-hero-ink/40" />
          </div>
          <Container className="flex flex-col gap-5">
            <p className="eyebrow text-hero-gold">{t.eyebrow}</p>
            <h1 id="tours-heading" className="max-w-4xl text-display text-hero-ink">
              {t.title}
            </h1>
            <p className="max-w-xl text-lg text-hero-ink/80">{t.subtitle}</p>
          </Container>
        </section>
      )}

      {tours.length > 0 && (
        <Section id={TOUR_LIST_ID} aria-labelledby="tours-list-heading" className="scroll-mt-24">
          <h2 id="tours-list-heading" className="mb-8 text-3xl md:text-4xl">
            {t.listTitle}
          </h2>
          <ul className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
            {tours.map((tour) => (
              <li key={tour.id} id={tourAnchor(tour.slug)} className={cn("scroll-mt-28", tour.stops.length > 0 && "md:col-span-full")}>
                <TourCard tour={tour} />
              </li>
            ))}
          </ul>
        </Section>
      )}

      <CtaBanner title={t.custom.title} buttonLabel={t.custom.button} href="/contact?tour=1" afterBand={tours.length === 0} />
    </>
  );
}
