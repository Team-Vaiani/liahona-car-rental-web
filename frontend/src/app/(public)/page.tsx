import type { Metadata } from "next";
import { getSiteContent } from "@/api/site-content-cache";
import { listTours } from "@/api/tours";
import { listFeaturedVehicles } from "@/api/vehicles";
import { CtaBanner } from "@/components/sections/cta-banner";
import { HowItWorks } from "@/components/sections/how-it-works";
import { RentalsShowcase } from "@/components/sections/rentals-showcase";
import { JsonLd } from "@/components/seo/json-ld";
import Link from "next/link";
import { ArrowLink, Band, Button, ButtonArrow, CheckIcon, CompassStar, Container, Section, SectionHeading } from "@/components/ui";
import { content } from "@/content";
import { PublicReviews } from "@/features/reviews/components/public-reviews";
import { compassTour } from "@/features/tours/compass/places";
import { TourCompass } from "@/features/tours/tour-compass";
import { FeaturedVehicles } from "@/features/vehicles/components/featured-vehicles";
import { QuickSearch } from "@/features/search/quick-search";
import { plainText } from "@/lib/rich-text";
import { shareImage } from "@/lib/seo";
import { contactPhone } from "@/lib/site-content";
import { businessSchema } from "@/lib/structured-data";

export const metadata: Metadata = {
  title: { absolute: content.seo.defaultTitle },
  description: content.home.meta.description,
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    siteName: content.site.name,
    locale: content.seo.locale,
    title: content.seo.defaultTitle,
    description: content.home.meta.description,
    url: "/",
    images: [shareImage],
  },
};

export default async function HomePage() {
  const t = content.home;
  // Loaded on the server so the page arrives complete for search engines.
  const [featured, tours, site] = await Promise.all([listFeaturedVehicles(), listTours(), getSiteContent()]);

  return (
    <>
      <JsonLd
        data={businessSchema({
          phone: contactPhone(site),
          description: plainText(site.general.tagline),
          address: plainText(site.contact.address),
        })}
      />

      {/*
        Hero: the logo's navy field, the compass star turning slowly behind it. The headline, its promise and three
        short perks on the left; the booking card stands on the right, so the first thing to do sits beside the
        first thing to read.
      */}
      <section
        id="search"
        className="hero-brand relative isolate flow-root scroll-mt-24 py-14 md:py-20 lg:py-24"
        aria-labelledby="hero-heading"
      >
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
          <div className="absolute -bottom-64 -left-56 w-2xl opacity-20 lg:-left-40">
            <CompassStar className="compass-turn w-full" lightClassName="fill-hero-gold" shadeClassName="fill-hero-ink/40" />
          </div>
        </div>
        <Container>
          <div className="grid gap-12 lg:grid-cols-12 lg:items-center lg:gap-14">
            <div className="flex flex-col gap-6 lg:col-span-7">
              <p className="eyebrow text-hero-gold">{t.hero.eyebrow}</p>
              <h1 id="hero-heading" className="text-display text-hero-ink">
                {t.hero.title}
              </h1>
              <p className="max-w-xl text-lg text-hero-muted md:text-xl">{t.hero.subtitle}</p>
              <ul aria-label={t.hero.perksLabel} className="mt-2 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:gap-x-6">
                {t.hero.perks.map((perk) => (
                  <li key={perk} className="flex items-center gap-2 text-hero-ink">
                    <span className="flex size-6 items-center justify-center rounded-full bg-hero-gold text-hero">
                      <CheckIcon aria-hidden="true" className="size-3.5" />
                    </span>
                    {perk}
                  </li>
                ))}
              </ul>
            </div>
            <div className="lg:col-span-5">
              <QuickSearch layout="panel" />
            </div>
          </div>
        </Container>
      </section>

      {/* Tours: a navy panel straight after the hero, with the compass pointing to each tour in turn (a still star until there are tours). */}
      <Section aria-labelledby="tours-panel-heading" className="pb-0 md:pb-0">
        <div className="ink relative isolate overflow-hidden rounded-xl px-6 py-12 md:px-12 md:py-16">
          {tours.length === 0 && (
            <div aria-hidden="true" className="pointer-events-none absolute -top-24 -right-40 -z-10 w-xl opacity-30 md:-right-16">
              <CompassStar className="compass-turn w-full" lightClassName="fill-hero-gold" shadeClassName="fill-hero-ink/40" />
            </div>
          )}
          <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:items-center lg:gap-10">
            <div className="flex max-w-2xl flex-col gap-5 lg:col-span-5">
              <p className="eyebrow text-hero-gold">{t.toursPanel.eyebrow}</p>
              <h2 id="tours-panel-heading" className="text-3xl md:text-4xl">
                {t.toursPanel.title}
              </h2>
              <p className="max-w-xl text-lg text-muted">{t.toursPanel.body}</p>
              <div className="mt-2 flex flex-wrap gap-3">
                <Button asChild size="lg" variant="accent">
                  <Link href="/tours">
                    {t.toursPanel.primary}
                    <ButtonArrow />
                  </Link>
                </Button>
                <Button asChild size="lg" variant="outline">
                  <Link href="/contact?tour=1">{t.toursPanel.secondary}</Link>
                </Button>
              </div>
            </div>
            {tours.length > 0 && <TourCompass tours={tours.map(compassTour)} className="lg:col-span-7" />}
          </div>
        </div>
      </Section>

      <Section aria-labelledby="featured-heading">
        <SectionHeading
          id="featured-heading"
          eyebrow={t.featured.eyebrow}
          title={t.featured.title}
          description={t.featured.description}
          action={<ArrowLink href="/vehicles">{t.featured.viewAll}</ArrowLink>}
        />
        <FeaturedVehicles initialData={featured} />
      </Section>

      <Band>
        <HowItWorks eyebrow={t.howItWorks.eyebrow} title={t.howItWorks.title} steps={t.howItWorks.steps} />
      </Band>

      <RentalsShowcase section="tours" hideWhenEmpty />
      <RentalsShowcase section="renters" hideWhenEmpty />

      <PublicReviews />

      <CtaBanner title={t.cta.title} body={[t.cta.body]} buttonLabel={content.nav.bookCta.label} href={content.nav.bookCta.href} />
    </>
  );
}
