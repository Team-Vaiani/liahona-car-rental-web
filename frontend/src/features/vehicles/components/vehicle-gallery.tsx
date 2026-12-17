"use client";

import { useEffect, useRef, useState } from "react";
import type { ImageAsset } from "@/assets/config";
import { ChevronLeftIcon, ChevronRightIcon, Media, mediaFrameClass, MediaPicture } from "@/components/ui";
import { content } from "@/content";
import { cn } from "@/lib/cn";

const t = content.vehicleDetail;
const sizes = "(min-width: 64rem) 58vw, 100vw";

/**
 * The photos on a car's page: every photo staff added, the card photo first. With more than one, they sit in a
 * strip people swipe left or right (or step through with the arrows and thumbnails); one photo shows on its own.
 */
export function VehicleGallery({ images: photos }: { images: ImageAsset[] }) {
  const first = photos[0];
  if (!first) return null;
  if (photos.length === 1) {
    return <Media asset={first} priority sizes={sizes} className="vehicle-stage aspect-video" />;
  }
  return <Swipe photos={photos} />;
}

function Swipe({ photos }: { photos: ImageAsset[] }) {
  const stripRef = useRef<HTMLUListElement>(null);
  const [current, setCurrent] = useState(0);
  const count = photos.length;

  // Follow the strip as it is swiped or scrolled: the photo nearest the middle is the current one.
  useEffect(() => {
    const strip = stripRef.current;
    if (!strip) return;
    const onScroll = () => setCurrent(Math.round(strip.scrollLeft / Math.max(1, strip.clientWidth)));
    strip.addEventListener("scroll", onScroll, { passive: true });
    return () => strip.removeEventListener("scroll", onScroll);
  }, []);

  const go = (index: number) => {
    const strip = stripRef.current;
    if (!strip) return;
    const next = (index + count) % count;
    const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    strip.scrollTo({ left: next * strip.clientWidth, behavior: smooth ? "smooth" : "auto" });
    setCurrent(next);
  };

  return (
    <div className="flex flex-col gap-3" role="group" aria-roledescription="carousel" aria-label={t.galleryLabel}>
      <div className={cn(mediaFrameClass("video", "vehicle-stage aspect-video"), "group/gallery")}>
        <ul
          ref={stripRef}
          className="absolute inset-0 flex snap-x snap-mandatory overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          onKeyDown={(e) => {
            if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
            e.preventDefault();
            go(current + (e.key === "ArrowLeft" ? -1 : 1));
          }}
          tabIndex={0}
          aria-label={t.galleryLabel}
        >
          {photos.map((photo, i) => (
            <li
              key={`${photo.src}-${i}`}
              aria-roledescription="slide"
              aria-label={t.slideOf(i + 1, count)}
              aria-hidden={i !== current || undefined}
              className="relative h-full w-full shrink-0 snap-center snap-always"
            >
              <MediaPicture asset={photo} sizes={sizes} priority={i === 0} loading="eager" />
            </li>
          ))}
        </ul>
        <ArrowButton side="left" label={t.previousPhoto} onClick={() => go(current - 1)} />
        <ArrowButton side="right" label={t.nextPhoto} onClick={() => go(current + 1)} />
        <p
          aria-live="polite"
          className="pointer-events-none absolute right-3 bottom-3 rounded-full border border-border bg-card/90 px-2.5 py-1 text-xs font-medium text-foreground tabular-nums"
        >
          {t.slideOf(current + 1, count)}
        </p>
      </div>

      <ul className="grid grid-cols-5 gap-2">
        {photos.map((photo, i) => (
          <li key={`${photo.src}-${i}`}>
            <button
              type="button"
              aria-label={t.viewPhoto(i + 1)}
              aria-pressed={i === current}
              onClick={() => go(i)}
              className={cn(
                "block w-full overflow-hidden rounded-lg border-2 border-transparent transition-colors duration-(--duration-fast)",
                i === current ? "border-primary" : "hover:border-border-strong",
              )}
            >
              <Media asset={{ ...photo, label: `${i + 1}` }} sizes="12vw" className="vehicle-stage aspect-video rounded-md border-0" />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function ArrowButton({ side, label, onClick }: { side: "left" | "right"; label: string; onClick: () => void }) {
  const Icon = side === "left" ? ChevronLeftIcon : ChevronRightIcon;
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className={cn(
        "absolute top-1/2 z-[1] grid size-10 -translate-y-1/2 place-items-center rounded-full border border-border bg-card/90 text-foreground shadow-sm transition-colors duration-(--duration-fast) hover:bg-card",
        side === "left" ? "left-3" : "right-3",
      )}
    >
      <Icon className="size-5" aria-hidden="true" />
    </button>
  );
}
