import type { Metadata } from "next";
import { getSiteContent } from "@/api/site-content-cache";
import { listFeaturedVehicles } from "@/api/vehicles";
import { CtaBanner } from "@/components/sections/cta-banner";
import { HowItWorks } from "@/components/sections/how-it-works";
import { RentalsShowcase } from "@/components/sections/rentals-showcase";
import { JsonLd } from "@/components/seo/json-ld";
import { ArrowLink, Band, CompassStar, Container, Section, SectionBackdrop } from "@/components/ui";
import { content } from "@/content";
import { PublicReviews } from "@/features/reviews/components/public-reviews";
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
  const [featured, site] = await Promise.all([listFeaturedVehicles(), getSiteContent()]);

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
        Hero: a navy field drawn from the logo's L, with the compass star turning slowly behind the headline. The
        booking bar is the one raised object, full width, hanging over into the band below so the hero hands off
        to the vehicles instead of just ending. Opposite the headline: the tours invitation, set as type.
      */}
      <section
        id="search"
        className="hero-brand relative isolate z-10 flow-root scroll-mt-24 pt-14 md:pt-20 lg:pt-24"
        aria-labelledby="hero-heading"
      >
        {/* The star is clipped to the navy field; the booking bar, which hangs below it, is not. */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
          <div className="absolute top-1/2 -right-48 w-2xl -translate-y-1/2 opacity-25 lg:-right-32 lg:opacity-30">
            <CompassStar className="compass-turn w-full" lightClassName="fill-hero-gold" shadeClassName="fill-hero-ink/40" />
          </div>
        </div>
        <Container>
          <div className="grid gap-10 lg:grid-cols-12 lg:items-end lg:gap-12">
            <div className="flex flex-col gap-5 lg:col-span-7">
              <p className="eyebrow text-hero-gold">{t.hero.eyebrow}</p>
              <h1 id="hero-heading" className="text-display text-hero-ink">
                {t.hero.title}
              </h1>
              <p className="max-w-xl text-lg text-hero-muted md:text-xl">{t.hero.subtitle}</p>
            </div>
            <aside
              aria-labelledby="hero-tours-heading"
              className="flex flex-col gap-3 border-l-2 border-hero-gold py-1 pl-5 lg:col-span-5 lg:max-w-sm lg:justify-self-end"
            >
              <h2 id="hero-tours-heading" className="eyebrow text-hero-gold">
                {t.hero.toursTitle}
              </h2>
              <p className="font-heading text-xl text-hero-ink md:text-2xl">{t.hero.toursBody}</p>
              <ArrowLink href="/tours" className="self-start text-hero-ink">
                {t.hero.toursLink}
              </ArrowLink>
            </aside>
          </div>
          <div className="relative z-10 mt-12 -mb-16 md:mt-14 md:-mb-20 lg:mt-16">
            <QuickSearch />
          </div>
        </Container>
      </section>

      <Band variant="continuous">
        {/*
          The featured vehicles sit on a street at sunset: the photo rises out of the band under the booking bar,
          is quiet behind the heading, clear behind the cards, and fades out before How It Works.
          `isolate` keeps it above the band's tint.
        */}
        <div className="relative isolate">
          <SectionBackdrop asset="featuredBackdrop" />
          <Section aria-labelledby="featured-heading" className="pt-28 md:pt-36">
            <div className="mb-8 flex flex-col gap-2 md:mb-10 md:flex-row md:items-end md:justify-between md:gap-6">
              <div className="flex flex-col gap-1">
                <h2 id="featured-heading">{t.featured.title}</h2>
                <p className="text-muted">{t.featured.description}</p>
              </div>
              <ArrowLink href="/vehicles" className="self-start md:self-auto">
                {t.featured.viewAll}
              </ArrowLink>
            </div>
            <FeaturedVehicles initialData={featured} />
          </Section>
        </div>

        <HowItWorks title={t.howItWorks.title} steps={t.howItWorks.steps} />
        <RentalsShowcase section="tours" />
        <RentalsShowcase section="renters" />
      </Band>

      <PublicReviews />

      <CtaBanner title={t.cta.title} body={[t.cta.body]} buttonLabel={content.nav.bookCta.label} href={content.nav.bookCta.href} />
    </>
  );
}
