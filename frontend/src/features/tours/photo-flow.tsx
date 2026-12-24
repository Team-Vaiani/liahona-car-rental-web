"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from "react";
import { Button, ChevronLeftIcon, ChevronRightIcon, CompassStar, PauseIcon, PlayIcon } from "@/components/ui";
import { content } from "@/content";
import { cn } from "@/lib/cn";

const t = content.tours.carousel;

export interface FlowPhoto {
  title: string;
  /** A second line under the title, e.g. the tour a place belongs to. */
  detail?: string;
  /** Null shows the brand's compass star. */
  src: string | null;
  alt: string;
}

/** How long a photo stays in front before the next one comes forward. */
const HOLD_MS = 4000;
/** The spring that moves the photos: higher is quicker. Critically damped, so it glides in without bouncing. */
const STIFFNESS = 70;
/** Fewer photos than this do not go round in a loop: the jump from one end to the other would be visible. */
const MIN_LOOP = 6;

const mod = (value: number, n: number) => ((value % n) + n) % n;

/**
 * Photos that move past in 3D: one in front, the ones beside it turned away and receding into the dark. They
 * advance on their own, follow a finger or the mouse when dragged, and lean slightly towards the pointer. The look
 * lives in globals.css under .photo-flow.
 *
 * They hold still while hovered, focused, off screen or in a hidden tab, and once the visitor pauses them or takes
 * over with the arrows. With reduced motion nothing moves on its own and changes are instant.
 */
export function PhotoFlow({
  label,
  photos,
  href,
  sizes,
  className,
}: {
  label: string;
  photos: FlowPhoto[];
  /** Where the photo in front leads, if anywhere. */
  href?: string;
  sizes: string;
  className?: string;
}) {
  const count = photos.length;
  const loop = count >= MIN_LOOP;
  const rootRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<HTMLUListElement>(null);
  // Where the photos are heading, where they are, and how fast they move, in photos. Kept out of React state: they change every frame.
  const motion = useRef({ target: 0, position: 0, velocity: 0, frame: 0, last: 0 });
  const drag = useRef<{ x: number; start: number; moved: boolean; time: number; speed: number } | null>(null);
  const dragged = useRef(false);

  const [front, setFront] = useState(0);
  const [stopped, setStopped] = useState(false);
  const [held, setHeld] = useState(false);
  const [visible, setVisible] = useState(false);
  const [reduced, setReduced] = useState(false);
  const running = count > 1 && !stopped && !held && visible && !reduced;

  /** Places every card for the current position. */
  const draw = useCallback(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    const { position } = motion.current;
    Array.from(scene.children).forEach((child, i) => {
      const card = child as HTMLElement;
      const d = loop ? mod(i - position + count / 2, count) - count / 2 : i - position;
      card.style.setProperty("--d", d.toFixed(4));
      card.style.setProperty("--c", Math.max(-1, Math.min(1, d)).toFixed(4));
      card.style.setProperty("--a", Math.abs(d).toFixed(4));
      card.style.zIndex = String(100 - Math.round(Math.abs(d) * 10));
      card.style.pointerEvents = Math.abs(d) > 2.5 ? "none" : "";
    });
  }, [count, loop]);

  /** Runs the spring until the photos settle on their target. */
  const animate = useCallback(() => {
    const m = motion.current;
    if (m.frame) return;
    m.last = performance.now();
    const step = (now: number) => {
      // A slow frame (or a tab left in the background) must not fling the photos.
      const dt = Math.min((now - m.last) / 1000, 1 / 30);
      m.last = now;
      m.velocity += (STIFFNESS * (m.target - m.position) - 2 * Math.sqrt(STIFFNESS) * m.velocity) * dt;
      m.position += m.velocity * dt;
      const settled = Math.abs(m.target - m.position) < 0.001 && Math.abs(m.velocity) < 0.01;
      if (settled) {
        m.position = m.target;
        m.velocity = 0;
      }
      draw();
      m.frame = settled ? 0 : requestAnimationFrame(step);
    };
    m.frame = requestAnimationFrame(step);
  }, [draw]);

  const goTo = useCallback(
    (target: number) => {
      const m = motion.current;
      m.target = loop ? target : Math.max(0, Math.min(count - 1, target));
      setFront(mod(m.target, count));
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        m.position = m.target;
        m.velocity = 0;
        draw();
      } else {
        animate();
      }
    },
    [animate, count, draw, loop],
  );

  useEffect(() => {
    const root = rootRef.current;
    const m = motion.current;
    if (!root) return;
    draw();
    root.dataset.ready = "";
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onQuery = () => setReduced(query.matches);
    onQuery();
    query.addEventListener("change", onQuery);
    let onScreen = false;
    const sync = () => setVisible(onScreen && document.visibilityState === "visible");
    const observer = new IntersectionObserver(
      ([entry]) => {
        onScreen = Boolean(entry?.isIntersecting);
        sync();
      },
      { threshold: 0.4 },
    );
    observer.observe(root);
    document.addEventListener("visibilitychange", sync);
    return () => {
      query.removeEventListener("change", onQuery);
      document.removeEventListener("visibilitychange", sync);
      observer.disconnect();
      cancelAnimationFrame(m.frame);
      m.frame = 0;
    };
  }, [draw]);

  useEffect(() => {
    if (!running) return;
    const timer = window.setTimeout(() => {
      const next = motion.current.target + 1;
      goTo(!loop && next >= count ? 0 : next);
    }, HOLD_MS);
    return () => window.clearTimeout(timer);
  }, [running, front, goTo, loop, count]);

  /** The arrows and a drag hand the photos over to the visitor, so they stop moving on their own. */
  function choose(target: number) {
    setStopped(true);
    goTo(target);
  }

  const cardWidth = () => (sceneRef.current?.firstElementChild as HTMLElement | null)?.offsetWidth ?? 1;

  function onPointerDown(event: PointerEvent) {
    dragged.current = false;
    if (count < 2 || (event.pointerType === "mouse" && event.button !== 0)) return;
    drag.current = { x: event.clientX, start: motion.current.position, moved: false, time: event.timeStamp, speed: 0 };
  }

  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    const m = motion.current;
    const d = drag.current;
    if (!d) {
      if (event.pointerType !== "mouse" || reduced) return;
      const box = event.currentTarget.getBoundingClientRect();
      const x = (event.clientX - box.left) / box.width - 0.5;
      const y = (event.clientY - box.top) / box.height - 0.5;
      sceneRef.current?.style.setProperty("--tilt-y", `${(x * 8).toFixed(2)}deg`);
      sceneRef.current?.style.setProperty("--tilt-x", `${(y * -6).toFixed(2)}deg`);
      return;
    }
    const shift = d.x - event.clientX;
    if (!d.moved) {
      if (Math.abs(shift) < 8) return;
      d.moved = true;
      dragged.current = true;
      setStopped(true);
      event.currentTarget.setPointerCapture(event.pointerId);
      cancelAnimationFrame(m.frame);
      m.frame = 0;
    }
    const before = m.position;
    const position = d.start + shift / (cardWidth() * 0.7);
    m.position = loop ? position : Math.max(-0.3, Math.min(count - 0.7, position));
    const seconds = Math.max(event.timeStamp - d.time, 1) / 1000;
    d.speed = (m.position - before) / seconds;
    d.time = event.timeStamp;
    draw();
  }

  function onPointerEnd() {
    const d = drag.current;
    drag.current = null;
    if (!d?.moved) return;
    // A flick carries on to the next photo; a slow drag settles on the nearest.
    motion.current.velocity = Math.max(-8, Math.min(8, d.speed));
    goTo(Math.round(motion.current.position + Math.max(-1, Math.min(1, d.speed * 0.12))));
  }

  function onPointerLeave() {
    sceneRef.current?.style.removeProperty("--tilt-x");
    sceneRef.current?.style.removeProperty("--tilt-y");
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    choose(motion.current.target + (event.key === "ArrowRight" ? 1 : -1));
  }

  /** The shortest way from the photo in front to photo `i`. */
  const targetOf = (i: number) => {
    const { target } = motion.current;
    if (!loop) return i;
    return target + mod(i - target + count / 2, count) - count / 2;
  };

  if (count === 0) return null;
  const current = photos[front];

  return (
    <div
      ref={rootRef}
      role="group"
      aria-label={label}
      className={cn("photo-flow flex min-w-0 flex-col gap-4", className)}
      onPointerEnter={(event) => event.pointerType === "mouse" && setHeld(true)}
      onPointerLeave={(event) => event.pointerType === "mouse" && setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={(event) => !event.currentTarget.contains(event.relatedTarget) && setHeld(false)}
      onKeyDown={onKeyDown}
    >
      <div
        className="photo-flow-stage cursor-grab select-none active:cursor-grabbing"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
        onPointerLeave={onPointerLeave}
        onClickCapture={(event) => {
          // The click that ends a drag is not a click on the photo.
          if (dragged.current) {
            event.preventDefault();
            event.stopPropagation();
          }
        }}
        onDragStart={(event) => event.preventDefault()}
      >
        <ul ref={sceneRef} className="photo-flow-scene">
          {photos.map((photo, i) => (
            <li
              key={`${photo.title}-${i}`}
              data-front={i === front || undefined}
              className="photo-flow-card overflow-hidden rounded-lg bg-hero shadow-float"
              onClick={() => i !== front && choose(targetOf(i))}
            >
              {photo.src ? (
                <Image
                  src={photo.src}
                  alt={photo.alt}
                  fill
                  sizes={sizes}
                  draggable={false}
                  unoptimized={/^https?:\/\//.test(photo.src)}
                  className="object-cover"
                />
              ) : (
                <span role="img" aria-label={photo.alt} className="grid size-full place-items-center">
                  <CompassStar className="w-1/4" lightClassName="fill-hero-gold" shadeClassName="fill-hero-ink/60" />
                </span>
              )}
              <span aria-hidden="true" className="photo-flow-shade" />
              <span aria-hidden="true" className="photo-sheen" />
              <span aria-hidden="true" className="photo-flow-marks" />
              {href && i === front && (
                <Link href={href} draggable={false} className="absolute inset-0">
                  <span className="sr-only">{photo.title}</span>
                </Link>
              )}
            </li>
          ))}
        </ul>
      </div>

      <div className="flex items-end justify-between gap-4 max-sm:flex-col max-sm:items-stretch max-sm:gap-2">
        {/* Announced only once the visitor is in charge: photos moving on their own should not interrupt a screen reader. */}
        <div aria-live={stopped ? "polite" : "off"} className="min-w-0">
          <div key={front} className="photo-flow-caption">
            <p className="truncate text-lg leading-snug font-semibold">{current.title}</p>
            <p className="text-sm text-muted tabular-nums">
              {current.detail && `${current.detail} · `}
              {t.position(front + 1, count)}
            </p>
          </div>
        </div>
        {count > 1 && (
          <div className="flex shrink-0 justify-end gap-2">
            {!reduced && (
              <Button variant="ghost" size="sm" aria-label={stopped ? t.play : t.pause} onClick={() => setStopped(!stopped)}>
                {stopped ? <PlayIcon aria-hidden="true" className="size-4" /> : <PauseIcon aria-hidden="true" className="size-4" />}
              </Button>
            )}
            <Button variant="outline" size="sm" aria-label={t.previous} disabled={!loop && front === 0} onClick={() => choose(motion.current.target - 1)}>
              <ChevronLeftIcon aria-hidden="true" className="size-4" />
            </Button>
            <Button
              variant="outline"
              size="sm"
              aria-label={t.next}
              disabled={!loop && front === count - 1}
              onClick={() => choose(motion.current.target + 1)}
            >
              <ChevronRightIcon aria-hidden="true" className="size-4" />
            </Button>
          </div>
        )}
      </div>
      {count > 1 && !reduced && (
        <div aria-hidden="true" className="h-0.5 overflow-hidden rounded-full bg-border">
          <div
            key={front}
            data-running={running || undefined}
            className="photo-flow-progress h-full bg-accent"
            style={{ "--flow-hold": `${HOLD_MS}ms` } as CSSProperties}
          />
        </div>
      )}
    </div>
  );
}
