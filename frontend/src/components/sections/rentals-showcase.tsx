"use client";

import { useEffect, useRef, useState } from "react";
import { rentalPhotoSlots, type ImageAsset } from "@/assets/config";
import { ArrowButton, ArrowLink, Button, ChevronLeftIcon, ChevronRightIcon, Media, PhotoGallery, Section } from "@/components/ui";
import { content } from "@/content";
import { usePublishedRentalPhotos } from "@/features/website/hooks/use-rental-photos";
import type { RentalPhotoSection } from "@/types";

const t = content.home.rentals;

/**
 * One of the two home page sections between How it works and the reviews: "Group Tours & Guests" (section
 * "tours") or "Car Renters with Actual Units" ("renters"), each in a scroll-snap row (four across on wide
 * screens, three on tablets, one with the next peeking in on phones). Round previous/next buttons sit over
 * the row's ends and move it one photo at a time; each hides at its end. Phones can also swipe, and the row
 * scrolls with the arrow keys once focused. The photos are the ones staff switched on in the Website editor
 * for this section, newest first. They are 4:5 social media posts, shown whole except for the bottom 5.5%, which holds the "Call/text" phone line (the frame is
 * --aspect-post, pinned to the top). Until there are any (and while they load) the row shows empty frames of
 * the same shape, so the section keeps its size.
 *
 * "View tours & transfers" / "View more rentals" opens every photo of the section in the phone-style
 * PhotoGallery over the page. Until staff have added photos there is nothing to show, so it links to the
 * section's page (Tours & Transfers, or the vehicles) instead.
 */
export function RentalsShowcase({ section, hideWhenEmpty = false }: { section: RentalPhotoSection; hideWhenEmpty?: boolean }) {
  const s = t.sections[section];
  const headingId = `rentals-${section}-heading`;
  const trackRef = useRef<HTMLUListElement>(null);
  const [atStart, setAtStart] = useState(true);
  const [atEnd, setAtEnd] = useState(false);
  const [galleryOpen, setGalleryOpen] = useState(false);
  // Both sections share the one list (one request); each keeps its own photos.
  const { data } = usePublishedRentalPhotos();
  const mine = data?.filter((photo) => photo.section === section) ?? [];
  const photos: ImageAsset[] = mine.length
    ? mine.map((photo) => ({ src: photo.photoUrl, alt: photo.caption || s.photoAlt, label: s.photoAlt, ratio: "post" }))
    : rentalPhotoSlots.map((slot) => ({ ...slot, alt: s.photoAlt }));
  const total = photos.length;

  // Which ends the row has reached, so the buttons that cannot move it any further switch off.
  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;
    const update = () => {
      setAtStart(track.scrollLeft <= 1);
      setAtEnd(track.scrollLeft + track.clientWidth >= track.scrollWidth - 1);
    };
    update();
    track.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      track.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, [total]);

  /** Moves the row by one photo (a slide's width plus the gap after it). */
  const go = (delta: number) => {
    const track = trackRef.current;
    const slides = track?.children;
    if (!track || !slides || slides.length < 2) return;
    const step = (slides[1] as HTMLElement).offsetLeft - (slides[0] as HTMLElement).offsetLeft;
    const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    track.scrollBy({ left: delta * step, behavior: smooth ? "smooth" : "auto" });
  };

  const arrow =
    "absolute top-1/2 z-10 -translate-y-1/2 rounded-full border-border bg-surface shadow-md hover:bg-surface-muted disabled:pointer-events-none disabled:opacity-0";

  // Until staff add photos, a page can leave the section out rather than show empty frames.
  if (hideWhenEmpty && mine.length === 0) return null;

  return (
    <Section variant="ruled" aria-labelledby={headingId}>
      <div className="mb-8 flex flex-col gap-2 md:mb-10 md:flex-row md:items-end md:justify-between md:gap-6">
        <h2 id={headingId}>{s.title}</h2>
        {mine.length ? (
          <ArrowButton aria-haspopup="dialog" onClick={() => setGalleryOpen(true)} className="self-start md:self-auto">
            {s.viewMore}
          </ArrowButton>
        ) : (
          <ArrowLink href={s.href} className="self-start md:self-auto">
            {s.viewMore}
          </ArrowLink>
        )}
      </div>

      <div role="region" aria-roledescription="carousel" aria-label={s.label} className="relative -mx-gutter md:mx-0">
        <ul
          ref={trackRef}
          tabIndex={0}
          aria-label={s.label}
          className="flex items-start snap-x snap-mandatory gap-3 overflow-x-auto overscroll-x-contain px-gutter scroll-px-gutter [scrollbar-width:none] md:gap-4 md:px-0 md:scroll-px-0 [&::-webkit-scrollbar]:hidden"
        >
          {photos.map((photo, i) => (
            <li
              key={photo.src ?? i}
              role="group"
              aria-roledescription="slide"
              aria-label={t.slide(i + 1, total)}
              className="w-[78%] shrink-0 snap-start md:w-[calc((100%-var(--spacing)*8)/3)] lg:w-[calc((100%-var(--spacing)*12)/4)]"
            >
              {photo.src ? (
                // Served as uploaded; the frame trims only the phone line at the bottom.
                <div className="aspect-post overflow-hidden rounded-lg border border-border bg-placeholder">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={photo.src}
                    alt={photo.alt}
                    loading="lazy"
                    decoding="async"
                    className="block size-full object-cover object-top"
                  />
                </div>
              ) : (
                <Media asset={photo} />
              )}
            </li>
          ))}
        </ul>

        <Button
          size="icon"
          variant="outline"
          aria-label={t.previous}
          disabled={atStart}
          onClick={() => go(-1)}
          className={`${arrow} left-2 md:left-0 md:-translate-x-1/2`}
        >
          <ChevronLeftIcon aria-hidden="true" className="size-5" />
        </Button>
        <Button
          size="icon"
          variant="outline"
          aria-label={t.next}
          disabled={atEnd}
          onClick={() => go(1)}
          className={`${arrow} right-2 md:right-0 md:translate-x-1/2`}
        >
          <ChevronRightIcon aria-hidden="true" className="size-5" />
        </Button>
      </div>

      <PhotoGallery
        open={galleryOpen}
        onOpenChange={setGalleryOpen}
        title={s.title}
        photos={mine.map((photo) => ({ src: photo.photoUrl, alt: photo.caption || s.photoAlt }))}
      />
    </Section>
  );
}
