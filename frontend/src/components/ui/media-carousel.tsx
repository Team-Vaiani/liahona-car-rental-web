"use client";

import { useEffect, useRef, useState } from "react";
import type { ImageAsset } from "@/assets/config";
import { cn } from "@/lib/cn";
import { Media, mediaFrameClass, MediaPicture } from "./media";

/** How long each photo stays before the next slides in (the home page's Tours & transfers teaser uses the same). */
const AUTO_SLIDE_MS = 2500;

export interface MediaCarouselProps {
  /** The photos in order. With one (or none), this is a plain <Media>. */
  assets: ImageAsset[];
  /** The frame's classes, as for <Media>. They reach every slide's <img> too (e.g. `[&_img]:object-contain`). */
  className?: string;
  sizes?: string;
  priority?: boolean;
  zoom?: boolean;
  fit?: "cover" | "contain";
  /**
   * The element whose hover or focus pauses the slides (found with `closest`), e.g. the card around the
   * photo, whose link covers it. Defaults to the frame itself.
   */
  hostSelector?: string;
}

/**
 * Several photos in one Media frame, each sliding in from the right every few seconds, with a quick eased
 * slide (--duration-slow, ease-in-out-strong) like the home page's Tours & transfers teaser. After the last photo
 * the first slides in again from the right (a copy of it waits at the end of the strip, and the strip jumps
 * back unseen). Small marks at the bottom show which photo is up; they are only a hint, since the frame usually
 * sits under a card's link.
 *
 * It holds still while its host is hovered or focused, while it is off screen or the tab is hidden, and for
 * good when reduced motion is on (the first photo stays).
 */
export function MediaCarousel({ assets, className, sizes = "100vw", priority, zoom, fit, hostSelector }: MediaCarouselProps) {
  const first = assets[0];
  if (!first || assets.length === 1) {
    return <Media asset={first ?? { src: null, alt: "", label: "", ratio: "video" }} className={className} sizes={sizes} priority={priority} zoom={zoom} fit={fit} />;
  }
  return <Slides assets={assets} className={className} sizes={sizes} priority={priority} zoom={zoom} fit={fit} hostSelector={hostSelector} />;
}

function Slides({ assets, className, sizes, priority, zoom, fit, hostSelector }: MediaCarouselProps & { sizes: string }) {
  const frameRef = useRef<HTMLDivElement>(null);
  const count = assets.length;
  // 0…count; `count` is the copy of the first photo at the end of the strip.
  const [index, setIndex] = useState(0);
  const [animate, setAnimate] = useState(true);
  const [paused, setPaused] = useState(false);
  const [onScreen, setOnScreen] = useState(false);
  const [seen, setSeen] = useState(false);
  const [tabVisible, setTabVisible] = useState(true);
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    const host = (hostSelector && frame.closest<HTMLElement>(hostSelector)) || frame;

    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onMotion = () => setReducedMotion(motion.matches);
    const onVisibility = () => setTabVisible(document.visibilityState === "visible");
    onMotion();
    onVisibility();
    motion.addEventListener("change", onMotion);
    document.addEventListener("visibilitychange", onVisibility);

    let hovered = false;
    let focused = false;
    const sync = () => setPaused(hovered || focused);
    const onEnter = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      hovered = true;
      sync();
    };
    const onLeave = () => {
      hovered = false;
      sync();
    };
    const onFocusIn = () => {
      focused = true;
      sync();
    };
    const onFocusOut = (e: FocusEvent) => {
      if (host.contains(e.relatedTarget as Node | null)) return;
      focused = false;
      sync();
    };
    host.addEventListener("pointerenter", onEnter);
    host.addEventListener("pointerleave", onLeave);
    host.addEventListener("focusin", onFocusIn);
    host.addEventListener("focusout", onFocusOut);

    const observer =
      "IntersectionObserver" in window
        ? new IntersectionObserver(
            ([entry]) => {
              const visible = Boolean(entry?.isIntersecting);
              setOnScreen(visible);
              if (visible) setSeen(true);
            },
            { threshold: 0.5 },
          )
        : null;
    observer?.observe(frame);

    return () => {
      motion.removeEventListener("change", onMotion);
      document.removeEventListener("visibilitychange", onVisibility);
      host.removeEventListener("pointerenter", onEnter);
      host.removeEventListener("pointerleave", onLeave);
      host.removeEventListener("focusin", onFocusIn);
      host.removeEventListener("focusout", onFocusOut);
      observer?.disconnect();
    };
  }, [hostSelector]);

  const active = !paused && onScreen && tabVisible && !reducedMotion;

  useEffect(() => {
    if (!active) return;
    const timer = window.setInterval(() => {
      setIndex((current) => {
        // Left on the copy (its slide ended while the tab was hidden): jump back to the first, unseen.
        if (current >= count) {
          setAnimate(false);
          return 0;
        }
        setAnimate(true);
        return current + 1;
      });
    }, AUTO_SLIDE_MS);
    return () => window.clearInterval(timer);
  }, [active, count]);

  // With reduced motion the first photo stays (also when it is switched on mid-way).
  const position = reducedMotion ? 0 : index;
  const shown = position % count;
  const slides = [...assets, assets[0]];

  return (
    <div ref={frameRef} className={mediaFrameClass(assets[0].ratio, className)}>
      <div
        className={cn(
          "absolute inset-0 flex",
          animate && !reducedMotion && "transition-transform duration-(--duration-slow) ease-in-out-strong motion-reduce:transition-none",
        )}
        style={{ transform: `translateX(-${position * 100}%)` }}
        onTransitionEnd={(e) => {
          if (e.target !== e.currentTarget || index < count) return;
          // On the copy of the first photo: jump to the real one, unseen.
          setAnimate(false);
          setIndex(0);
        }}
      >
        {slides.map((asset, i) => (
          <div key={i} aria-hidden={i !== shown || i === count ? true : undefined} className="relative h-full w-full shrink-0 overflow-hidden">
            <MediaPicture
              asset={asset}
              sizes={sizes}
              priority={priority && i === 0}
              zoom={zoom}
              fit={fit}
              loading={seen ? "eager" : "lazy"}
            />
          </div>
        ))}
      </div>
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-2 z-[1] flex justify-center gap-1.5">
        {assets.map((asset, i) => (
          <span
            key={`${asset.src}-${i}`}
            className={cn(
              "h-1.5 rounded-full transition-[width,background-color] duration-(--duration-slow) ease-in-out-strong",
              i === shown ? "w-4 bg-primary" : "w-1.5 bg-foreground/30",
            )}
          />
        ))}
      </div>
    </div>
  );
}
