"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Button, ButtonArrow, ChevronDownIcon, CompassStar, Container, PlayIcon, Price } from "@/components/ui";
import { content } from "@/content";
import { runJourney } from "./compass/journey";
import { journeyLegs } from "./compass/legs";
import type { CompassPhoto, CompassTour } from "./compass/places";
import { askHref, TOUR_LIST_ID, tourAnchor } from "./links";

const t = content.tours;

/** A photo that fills its frame, or the compass star until there is one. */
export function CompassPicture({ photo, sizes }: { photo: CompassPhoto; sizes: string }) {
  if (!photo.src) {
    return (
      <span className="hero-brand absolute inset-0 grid place-items-center">
        <CompassStar className="w-1/4" lightClassName="fill-hero-gold" shadeClassName="fill-hero-ink/60" />
      </span>
    );
  }
  return <Image src={photo.src} alt={photo.alt} fill sizes={sizes} fetchPriority="low" unoptimized={/^https?:\/\//.test(photo.src)} className="object-cover" />;
}

/**
 * The top of the Tours page: the headline on navy, and then, as the page scrolls (by itself at first), the compass that points the
 * way to each tour and opens its photos (compass/journey.ts moves it; styles/tours-compass.css has its look).
 *
 * Everything past the headline repeats the list of tours further down the page, so it is hidden from screen readers
 * and the keyboard: "See All Tours" takes them (and anyone in a hurry) straight to the list.
 */
export function ToursJourney({ tours }: { tours: CompassTour[] }) {
  const trackRef = useRef<HTMLDivElement>(null);
  const journey = useRef<ReturnType<typeof runJourney>>(null);
  const [playing, setPlaying] = useState(true);
  useEffect(() => {
    if (!trackRef.current) return;
    const running = runJourney(trackRef.current, tours, setPlaying);
    journey.current = running;
    return () => running?.stop();
  }, [tours]);

  const length = { "--screens": journeyLegs(tours.map((tour) => tour.photos.length)).total } as CSSProperties;
  return (
    <div ref={trackRef} className="journey" style={length}>
      <div data-part="stage" className="journey-stage">
        <div data-part="side" aria-hidden="true" className="journey-side">
          <div data-part="tabs" className="journey-tabs">
            {tours.map((tour) => (
              <button key={tour.slug} type="button" tabIndex={-1} className="compass-tab">
                {tour.short}
              </button>
            ))}
          </div>
          <div className="journey-panels">
            {tours.map((tour) => (
              <div key={tour.slug} data-part="panel" className="journey-panel">
                <p className="journey-name">{tour.title}</p>
                {tour.where && <p className="font-semibold text-price">{tour.where}</p>}
                {tour.description && <p className="text-lg text-muted">{tour.description}</p>}
                {tour.price === null ? (
                  <p className="journey-rate font-semibold text-price">{t.noPrice}</p>
                ) : (
                  <Price amount={tour.price} unit={tour.priceUnit || undefined} />
                )}
                <Button asChild size="lg" variant="accent" className="max-lg:portrait:w-full">
                  <Link href={askHref(tour.slug)} tabIndex={-1} prefetch={false}>
                    {t.ask}
                    <ButtonArrow />
                  </Link>
                </Button>
              </div>
            ))}
            <div data-part="closing" className="journey-panel journey-closing">
              <p className="journey-name">{t.compass.closing}</p>
              <ul>
                {tours.map((tour) => (
                  <li key={tour.slug}>
                    <a href={`#${tourAnchor(tour.slug)}`} tabIndex={-1}>
                      {tour.title}
                      <span>{tour.whereShort}</span>
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          </div>
          <canvas data-part="tape" className="journey-tape" />
        </div>

        <section data-part="cover" aria-labelledby="tours-heading" className="journey-cover hero-brand">
          <Container>
            <div className="journey-intro">
              <p className="eyebrow text-hero-gold">{t.eyebrow}</p>
              <h1 id="tours-heading" className="text-hero-ink">
                {t.title}
              </h1>
              <p className="text-lg text-hero-muted">{t.subtitle}</p>
              <p>
                <a href={`#${TOUR_LIST_ID}`} className="inline-flex min-h-control items-center font-semibold text-hero-gold underline-offset-4">
                  {t.compass.skip}
                </a>
              </p>
            </div>
          </Container>
        </section>

        <canvas data-part="compass" aria-hidden="true" className="compass-canvas" />

        {tours.map((tour) => (
          <div key={tour.slug} data-part="view" aria-hidden="true" className="compass-view">
            {tour.photos.length > 1 ? (
              <div className="journey-flight hero-brand">
                {tour.photos.map((photo, index) => (
                  <figure key={`${photo.title}-${index}`}>
                    <span className="journey-photo">
                      <CompassPicture photo={photo} sizes="(min-width: 64rem) 36vw, 74vw" />
                    </span>
                    <figcaption>{photo.title}</figcaption>
                  </figure>
                ))}
              </div>
            ) : (
              <div className="absolute inset-0">
                <CompassPicture photo={tour.photos[0]} sizes="(min-width: 64rem) 50vw, 100vw" />
              </div>
            )}
          </div>
        ))}

        {/* Always in sight: whether the page moves by itself, how far it still goes, and in manual mode a button that scrolls on. */}
        <div data-part="controls" role="group" aria-label={t.compass.controls} className="journey-controls">
          <button type="button" aria-pressed={playing} onClick={() => journey.current?.play(true)}>
            <PlayIcon aria-hidden="true" className="size-4" />
            {t.compass.autoplay}
          </button>
          {playing ? (
            <button key="manual" type="button" onClick={() => journey.current?.play(false)}>
              {t.compass.manual}
            </button>
          ) : (
            <button key="more" type="button" data-active="" onClick={() => journey.current?.next()}>
              <span data-part="more-start">{t.compass.start}</span>
              <span data-part="more-next">{t.compass.more}</span>
              <ChevronDownIcon aria-hidden="true" className="journey-more-arrow size-5" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
