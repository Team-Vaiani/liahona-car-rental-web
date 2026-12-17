import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTourBySlug, listTours } from "@/api/tours";
import { CtaBanner } from "@/components/sections/cta-banner";
import { RichText } from "@/components/sections/rich-text";
import { Button, ButtonArrow, ChevronLeftIcon, Price, Section } from "@/components/ui";
import { content } from "@/content";
import { TourGallery } from "@/features/tours/components/tour-gallery";
import { TourRowCard } from "@/features/tours/components/tour-row-card";
import { cn } from "@/lib/cn";
import { formatPhp } from "@/lib/currency";
import { buildMetadata } from "@/lib/seo";
import { listOf } from "@/lib/trips";

const t = content.tourDetail;

type Props = { params: Promise<{ slug: string }> };

/** Pre-builds a page for every transfer and tour so they load instantly and can be indexed; one staff add later is built when first asked for. */
export async function generateStaticParams() {
  const tours = await listTours();
  return tours.map((tour) => ({ slug: tour.slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const tour = await getTourBySlug(slug);
  if (!tour) return { title: t.metaFallbackTitle };

  return buildMetadata({
    title: tour.name,
    description: t.metaDescription(tour.name, formatPhp(tour.price), tour.unit, tour.capacity),
    path: `/special-offers/${tour.slug}`,
  });
}

/**
 * A transfer route's or tour package's own page. The title opens the page across its full width, as on the
 * site's other pages, with the owner's tagline and intro where given. Under it the page splits like a booking
 * page: the photo and the owner's details (write-up, reasons to book, itinerary, inclusions; each only where
 * given, since nothing on these pages is made up) in the wide column, and the price card in a narrow column
 * beside them. On phones the card comes straight after the photo. Then a banner for asking about the trip
 * (under the owner's closing heading, where given) and the other trips of the same kind. "Book now" opens the
 * trip's booking form (./book), where the customer books and pays online; "Ask about this trip" opens the contact
 * form with the trip named.
 */
export default async function TourPage({ params }: Props) {
  const { slug } = await params;
  const tour = await getTourBySlug(slug);
  if (!tour) notFound();

  const itinerary = tour.itinerary ?? [];
  const inclusions = tour.inclusions ?? [];
  const sections = tour.sections ?? [];
  const hasDetails = Boolean(tour.description) || sections.length > 0 || tour.highlights.length > 0 || itinerary.length > 0 || inclusions.length > 0;
  const others = (await listTours()).filter((other) => other.kind === tour.kind && other.slug !== tour.slug);

  return (
    <>
      <Section className="pt-6 md:pt-8">
        <div className="flex flex-col gap-6 md:gap-8">
          <div className="flex flex-col gap-4 md:gap-6">
            <Link
              href={`/special-offers#${listOf(tour.kind)}`}
              className="inline-flex min-h-control-sm items-center gap-1 self-start text-sm font-semibold underline-offset-4 hover:underline"
            >
              <ChevronLeftIcon className="size-4" aria-hidden="true" />
              {t.back}
            </Link>
            <header className="flex flex-col gap-2">
              <p className="text-sm font-semibold text-muted">{t.kind[tour.kind]}</p>
              <h1>{tour.name}</h1>
              {tour.tagline && <p className="font-semibold text-muted">{tour.tagline}</p>}
              {tour.intro && <p className="mt-1 max-w-prose text-lg text-muted">{tour.intro}</p>}
            </header>
          </div>

          {/*
            Wide screens: photo (row 1) and the details (row 2: reasons, itinerary, inclusions) in the left 8
            columns, the card spanning both rows on the right. Phones keep the source order: photo, card, details.
          */}
          <div className="grid gap-10 lg:grid-cols-12 lg:gap-x-12 lg:gap-y-16">
            <div className="lg:col-span-8 lg:row-start-1">
              <TourGallery name={tour.name} images={tour.images} />
            </div>

            <aside
              aria-label={t.priceLabel[tour.kind]}
              className={cn("lg:col-span-4 lg:col-start-9 lg:row-start-1", hasDetails && "lg:row-span-2")}
            >
              {/*
                The price card, built like the page's other tiles (the same radius, border and surface, no
                float): the fixed price and group size as a small ledger, then booking.
              */}
              <div className="flex flex-col overflow-hidden rounded-xl border border-border bg-surface">
                <dl className="flex flex-col px-5 md:px-6">
                  <div className="flex flex-col gap-1 py-4 md:py-5">
                    <dt className="text-sm text-muted">{t.priceLabel[tour.kind]}</dt>
                    <dd>
                      <Price amount={tour.price} unit={tour.unit} size="xl" />
                    </dd>
                  </div>
                  {tour.facts.map((fact) => (
                    <div key={fact.label} className="flex items-baseline justify-between gap-4 border-t border-border py-4">
                      <dt className="text-sm text-muted">{fact.label}</dt>
                      <dd className="text-right font-medium">{fact.value}</dd>
                    </div>
                  ))}
                </dl>
                <div className="flex flex-col gap-3 border-t border-border bg-surface-muted p-5 md:px-6">
                  <Button asChild size="lg" variant="accent">
                    <Link href={tour.price > 0 ? `/special-offers/${tour.slug}/book` : `/contact?tour=${tour.slug}&book=1`}>
                      {t.book}
                      <ButtonArrow />
                    </Link>
                  </Button>
                  <p className="text-sm text-muted">{t.bookNote}</p>
                </div>
              </div>
            </aside>

            {hasDetails && (
              <div className="flex flex-col gap-12 lg:col-span-8 lg:row-start-2 lg:gap-16">
                {tour.description && (
                  <RichText
                    html={tour.description}
                    className="max-w-prose text-lg [&_h2]:text-2xl [&_h2]:font-extrabold [&_h2]:tracking-display md:[&_h2]:text-3xl [&_h3]:text-xl"
                  />
                )}

                {sections.length > 0 && (
                  <div className="flex flex-col gap-10">
                    {sections.map((section, i) => (
                      <section key={section.title ?? i} className="flex flex-col gap-4">
                        {section.title && (
                          <h2 className="text-2xl font-extrabold tracking-display md:text-3xl">{section.title}</h2>
                        )}
                        {section.body.map((paragraph) => (
                          <p key={paragraph} className="max-w-prose text-lg">
                            {paragraph}
                          </p>
                        ))}
                        {section.list && section.list.length > 0 && <NumberedList items={section.list} />}
                        {section.bullets && section.bullets.length > 0 && <BulletList items={section.bullets} />}
                        {section.after?.map((paragraph) => (
                          <p key={paragraph} className="max-w-prose text-muted">
                            {paragraph}
                          </p>
                        ))}
                        {tour.map?.section === i && tour.map.image.src && (
                          // The route map whole, at its own shape, kept to a readable width.
                          <Image
                            src={tour.map.image.src}
                            alt={tour.map.image.alt}
                            width={tour.map.image.width}
                            height={tour.map.image.height}
                            unoptimized={tour.map.image.original}
                            sizes="(min-width: 32rem) 28rem, 100vw"
                            className="mt-2 h-auto w-full max-w-md rounded-lg border border-border"
                          />
                        )}
                      </section>
                    ))}
                  </div>
                )}

              {tour.highlights.length > 0 && (
                <section aria-labelledby="highlights-heading" className="flex flex-col gap-5">
                  <h2 id="highlights-heading" className="text-2xl font-extrabold tracking-display md:text-3xl">
                    {t.highlightsTitle[tour.kind]}
                  </h2>
                  <NumberedList items={tour.highlights} />
                </section>
              )}

                {itinerary.length > 0 && (
                  <section aria-labelledby="itinerary-heading" className="flex flex-col gap-5">
                    <h2 id="itinerary-heading" className="text-2xl font-extrabold tracking-display md:text-3xl">
                      {t.itineraryTitle}
                    </h2>
                    {/* A line runs down the left through one dot per stop, so the order reads at a glance. */}
                    <ol className="flex flex-col">
                      {itinerary.map((stop, i) => (
                        <li key={`${stop.time}-${stop.title}`} className="relative flex gap-4 pb-6 last:pb-0">
                          {i < itinerary.length - 1 && (
                            <span aria-hidden="true" className="absolute top-4 bottom-0 left-1.5 w-px bg-border-strong" />
                          )}
                          <span
                            aria-hidden="true"
                            className="relative mt-1.5 size-3 shrink-0 rounded-full border-2 border-primary bg-background"
                          />
                          <div className="flex min-w-0 flex-col gap-0.5">
                            {stop.time && <span className="text-sm font-semibold text-muted tabular-nums">{stop.time}</span>}
                            <span className="font-semibold">{stop.title}</span>
                            {stop.detail && <span className="text-muted">{stop.detail}</span>}
                          </div>
                        </li>
                      ))}
                    </ol>
                  </section>
                )}

                {inclusions.length > 0 && (
                  <section aria-labelledby="inclusions-heading" className="flex flex-col gap-5">
                    <h2 id="inclusions-heading" className="text-2xl font-extrabold tracking-display md:text-3xl">
                      {t.inclusionsTitle[tour.kind]}
                    </h2>
                    <BulletList items={inclusions} />
                  </section>
                )}
              </div>
            )}
          </div>
        </div>
      </Section>

      {/* Asking about the trip, in the site's standard closing banner, under the owner's closing words where given. */}
      <CtaBanner
        title={tour.closing?.title ?? t.askTitle}
        body={tour.closing?.body}
        buttonLabel={t.ask}
        href={`/contact?tour=${tour.slug}`}
      />

      {others.length > 0 && (
        <Section className="pt-0 md:pt-0">
          <section aria-labelledby="more-heading" className="flex flex-col gap-5 border-t border-border pt-10">
            <h2 id="more-heading" className="text-2xl font-extrabold tracking-display md:text-3xl">
              {t.moreTitle}
            </h2>
            {/* The same cards as the Tours & Transfers page. */}
            <ul className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
              {others.map((other) => (
                <li key={other.slug}>
                  <TourRowCard name={other.name} price={other.price} href={`/special-offers/${other.slug}`} photo={other.images[0]} />
                </li>
              ))}
            </ul>
          </section>
        </Section>
      )}
    </>
  );
}

/**
 * Points numbered in the owner's order. The number is drawn, so the list itself carries it for screen readers.
 * Short points sit in two columns; points a paragraph long run in one, since side by side their uneven
 * lengths leave a gap under the shorter one.
 */
function NumberedList({ items }: { items: { title: string; body: string }[] }) {
  const short = items.every((item) => item.body.length <= 100);
  return (
    <ol className={cn("grid gap-x-8 gap-y-6", short && "sm:grid-cols-2")}>
      {items.map((item, i) => (
        <li key={item.title} className="flex items-start gap-4">
          <span
            aria-hidden="true"
            className="grid size-8 shrink-0 place-items-center rounded-full border border-border-strong font-heading text-sm font-bold text-primary tabular-nums"
          >
            {i + 1}
          </span>
          <div className="flex flex-col gap-1 pt-1">
            <span className="font-semibold">{item.title}</span>
            <span className="text-muted">{item.body}</span>
          </div>
        </li>
      ))}
    </ol>
  );
}

/** Short items as bullets, in two columns where there is room. */
function BulletList({ items }: { items: string[] }) {
  return (
    <ul className="grid gap-x-8 gap-y-3 sm:grid-cols-2">
      {items.map((item) => (
        <li key={item} className="flex items-start gap-3">
          <span aria-hidden="true" className="mt-2.5 size-1.5 shrink-0 rounded-full bg-primary" />
          <span>{item}</span>
        </li>
      ))}
    </ul>
  );
}
