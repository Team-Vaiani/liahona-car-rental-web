"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLink, Price } from "@/components/ui";
import { content } from "@/content";
import type { Tour } from "@/types";

const AUTO_SLIDE_MS = 2500;
/** How long one auto-slide takes when the --duration-slow token can't be read. */
const SLIDE_FALLBACK_MS = 600;
const PAGE_HREF = "/special-offers";
/** A CSS time ("600ms", or ".6s" once minified) in milliseconds, or the fallback if it isn't one. */
function cssDurationMs(value: string) {
  const amount = parseFloat(value);
  if (Number.isNaN(amount)) return SLIDE_FALLBACK_MS;
  return value.trim().endsWith("ms") ? amount : amount * 1000;
}

/**
 * The home hero's teaser of transfers and tours, set as type in the slot opposite the headline (no card:
 * the booking bar stays the hero's one raised object). One offer at a time slides past in a scroll-snap
 * row; each is a link to its own page. `tours` are every transfer route and tour package, as the Tours &
 * Transfers page lists them (src/api/tours.ts). It moves on every few seconds until the
 * visitor takes over (swipes or scrolls it); it holds still while hovered or focused, off screen, in a
 * hidden tab, or when reduced motion is on. Moving it never moves focus.
 *
 * The auto-slide is tweened here in slide units rather than left to a native smooth scroll to a pixel
 * offset: if the row changes width mid-slide (a window resize), a native scroll would keep heading for a
 * stale offset, then snap back. Each frame places the row at its fraction of the current width, so the
 * slide carries on smoothly whatever happens to the layout.
 */
export function ToursCarousel({ tours: offers }: { tours: Tour[] }) {
  const t = content.home.toursTransfers;
  const scrollerRef = useRef<HTMLUListElement>(null);
  const regionRef = useRef<HTMLElement>(null);

  const [playing, setPlaying] = useState(true);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [onScreen, setOnScreen] = useState(false);
  const [tabVisible, setTabVisible] = useState(true);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [index, setIndex] = useState(0);
  const slideFrameRef = useRef<number | null>(null);

  /** The slide nearest the row's left edge (every slide is the row's full width). */
  const currentIndex = useCallback(() => {
    const scroller = scrollerRef.current;
    if (!scroller || !scroller.clientWidth) return 0;
    return Math.round(scroller.scrollLeft / scroller.clientWidth);
  }, []);

  // Reduced motion, tab visibility and whether the teaser is on screen.
  useEffect(() => {
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onMotion = () => setReducedMotion(motion.matches);
    const onVisibility = () => setTabVisible(document.visibilityState === "visible");
    onMotion();
    onVisibility();
    motion.addEventListener("change", onMotion);
    document.addEventListener("visibilitychange", onVisibility);

    const region = regionRef.current;
    const observer =
      region && "IntersectionObserver" in window
        ? new IntersectionObserver(([entry]) => setOnScreen(Boolean(entry?.isIntersecting)), { threshold: 0.5 })
        : null;
    if (region) observer?.observe(region);

    return () => {
      motion.removeEventListener("change", onMotion);
      document.removeEventListener("visibilitychange", onVisibility);
      observer?.disconnect();
    };
  }, []);

  /** Stops an auto-slide in flight and hands the row back to scroll snapping. */
  const cancelSlide = useCallback(() => {
    if (slideFrameRef.current !== null) cancelAnimationFrame(slideFrameRef.current);
    slideFrameRef.current = null;
    if (scrollerRef.current) delete scrollerRef.current.dataset.sliding;
  }, []);

  /** Eases the row to slide `to`, tracking its position as a fraction of slides, not pixels. */
  const slideTo = useCallback(
    (to: number) => {
      const scroller = scrollerRef.current;
      if (!scroller || !scroller.clientWidth) return;
      cancelSlide();
      const from = scroller.scrollLeft / scroller.clientWidth;
      const duration = cssDurationMs(getComputedStyle(scroller).getPropertyValue("--duration-slow"));
      const start = performance.now();
      // Snapping off while the row is between slides, or the browser pulls each frame back to one.
      scroller.dataset.sliding = "";
      const frame = (now: number) => {
        const t = Math.min(1, (now - start) / duration);
        const eased = t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
        scroller.scrollLeft = (from + (to - from) * eased) * scroller.clientWidth;
        if (t < 1) slideFrameRef.current = requestAnimationFrame(frame);
        else cancelSlide();
      };
      slideFrameRef.current = requestAnimationFrame(frame);
    },
    [cancelSlide],
  );

  useEffect(() => cancelSlide, [cancelSlide]);

  // Keep the counter current, and stop auto-sliding for good once the visitor moves the row themselves:
  // a swipe or drag, a sideways wheel or trackpad scroll, or the arrow keys inside it.
  // (Listening for input rather than for scroll events, so the auto-slide's own scrolling never counts.)
  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    const onScroll = () => setIndex(currentIndex());
    const stop = () => {
      cancelSlide();
      setPlaying(false);
    };
    const onWheel = (e: WheelEvent) => {
      if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) stop();
    };
    const onKey = (e: KeyboardEvent) => {
      if (["ArrowLeft", "ArrowRight", "Home", "End", "PageUp", "PageDown"].includes(e.key)) stop();
    };
    scroller.addEventListener("scroll", onScroll, { passive: true });
    scroller.addEventListener("pointerdown", stop);
    scroller.addEventListener("wheel", onWheel, { passive: true });
    scroller.addEventListener("keydown", onKey);
    return () => {
      scroller.removeEventListener("scroll", onScroll);
      scroller.removeEventListener("pointerdown", stop);
      scroller.removeEventListener("wheel", onWheel);
      scroller.removeEventListener("keydown", onKey);
    };
  }, [currentIndex, cancelSlide]);

  const active = playing &&!hovered && !focused && onScreen && tabVisible && !reducedMotion;

  useEffect(() => {
    if (!active) return;
    const timer = window.setInterval(() => slideTo((currentIndex() + 1) % offers.length), AUTO_SLIDE_MS);
    return () => window.clearInterval(timer);
  }, [active, currentIndex, slideTo, offers.length]);

  return (
    <section
      ref={regionRef}
      aria-roledescription="carousel"
      aria-labelledby="hero-tours-heading"
      className="flex flex-col gap-2"
      onPointerEnter={(e) => e.pointerType === "mouse" && setHovered(true)}
      onPointerLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocused(false);
      }}
    >
      {/*
        Beside the headline the small type sits straight on the dark hillside, with no panel, so it takes dark
        mode's light colours in either theme (the tiles keep the page theme's own photo treatment). Narrower, it
        sits under the headline on the light page's mist, in the page theme.
      */}
      <div className="photo-text flex items-baseline justify-between gap-4 text-sm">
        <h2 id="hero-tours-heading" className="font-body text-sm font-semibold tracking-normal text-muted">
          {t.title}
        </h2>
        <span aria-hidden="true" className="text-muted tabular-nums">
          {t.counter(index + 1, offers.length)}
        </span>
      </div>

      {/*
        Full-width slides. The small inset keeps each link's focus ring inside the scroll box, and the gap
        equals the inset on both sides, so one slide step is exactly the box's width and no neighbour shows.
      */}
      <ul
        ref={scrollerRef}
        className="-mx-1 flex gap-2 snap-x snap-mandatory data-sliding:snap-none overflow-x-auto overscroll-x-contain px-1 py-1 scroll-px-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {offers.map((offer, i) => (
          <li
            key={offer.slug}
            role="group"
            aria-roledescription="slide"
            aria-label={t.slide(i + 1, offers.length)}
            className="w-full shrink-0 snap-start"
          >
            {/* A tile over a faint photo of where the offer goes, as on the Tours & Transfers page. */}
            <Link
              href={`/special-offers/${offer.slug}`}
              className="group relative isolate flex flex-col gap-1 overflow-hidden rounded-xl border border-border bg-surface px-4 py-3 text-inherit no-underline"
            >
              {offer.images[0]?.src && (
                <Image
                  src={offer.images[0].src}
                  alt=""
                  fill
                  sizes="(min-width: 64rem) 24rem, 100vw"
                  unoptimized={offer.images[0].original}
                  className="tour-row-photo tour-row-photo-narrow -z-10 object-cover"
                  style={{ objectPosition: offer.images[0].focus }}
                />
              )}
              <span className="font-heading text-xl font-semibold tracking-tight text-foreground underline-offset-4 group-hover:underline lg:text-2xl">
                {offer.name}
              </span>
              <span className="flex flex-wrap items-baseline gap-x-2 text-sm text-muted">
                {offer.capacity}
                <span aria-hidden="true">·</span>
                <Price amount={offer.price} size="sm" usd="inline" />
              </span>
            </Link>
          </li>
        ))}
      </ul>

      <div className="photo-text flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <ArrowLink href={PAGE_HREF} className="text-sm whitespace-nowrap">
          {t.viewAll}
        </ArrowLink>
      </div>
    </section>
  );
}
