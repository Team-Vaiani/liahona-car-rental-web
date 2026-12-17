"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { CSSProperties, KeyboardEvent, PointerEvent } from "react";
import { Button, ChevronLeftIcon, ChevronRightIcon } from "@/components/ui";
import { content } from "@/content";
import { cn } from "@/lib/cn";
import type { PublicReview } from "@/types";
import { ReviewCard, ReviewDialog } from "./review-cards";

const t = content.home.reviews;
/** Cards drawn in the pile: the top one and the edges of the two under it. */
const VISIBLE = 3;
/** How far each card under the top one sits lower, and how much smaller it is. */
const STEP_PX = 14;
const STEP_SCALE = 0.05;
/** How long a swiped card takes to leave; matches --duration-slow. */
const LEAVE_MS = 400;
/** Movement before a press becomes a drag, so taps on "Read More" and the photo still work. */
const DRAG_START_PX = 8;

/**
 * Reviews as a pile of cards: the top one is read, and the visitor swipes it away (either side) to see
 * the next, which goes to the back of the pile so the reviews loop. On desktop the arrows below do the
 * same, and the arrow keys work once the pile has focus. Every card fills the same box, sized by the
 * longest review, so the pile never changes height as it turns.
 */
export function ReviewDeck({ reviews }: { reviews: PublicReview[] }) {
  const count = reviews.length;
  const [index, setIndex] = useState(0);
  const [dx, setDx] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [leaving, setLeaving] = useState<-1 | 1 | null>(null);
  const [open, setOpen] = useState<PublicReview | null>(null);
  const press = useRef<{ id: number; x: number; y: number; dragging: boolean } | null>(null);
  const justDragged = useRef(false);
  const timer = useRef<number | null>(null);

  useEffect(() => () => {
    if (timer.current !== null) window.clearTimeout(timer.current);
  }, []);

  const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /** Sends the top card off to one side, then puts it at the back of the pile. */
  const next = useCallback(
    (direction: -1 | 1 = -1) => {
      if (count < 2 || leaving) return;
      const done = () => {
        setIndex((i) => (i + 1) % count);
        setLeaving(null);
        setDx(0);
      };
      if (reducedMotion()) return done();
      setLeaving(direction);
      timer.current = window.setTimeout(done, LEAVE_MS);
    },
    [count, leaving],
  );

  /** Brings the card at the back of the pile back to the top. */
  const previous = useCallback(() => {
    if (count < 2 || leaving) return;
    setDx(0);
    setIndex((i) => (i - 1 + count) % count);
  }, [count, leaving]);

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (leaving || count < 2 || (e.pointerType === "mouse" && e.button !== 0)) return;
    press.current = { id: e.pointerId, x: e.clientX, y: e.clientY, dragging: false };
  };

  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const p = press.current;
    if (!p || p.id !== e.pointerId) return;
    const moveX = e.clientX - p.x;
    const moveY = e.clientY - p.y;
    if (!p.dragging) {
      if (Math.abs(moveY) > DRAG_START_PX && Math.abs(moveY) > Math.abs(moveX)) {
        press.current = null; // a vertical scroll, not a swipe
        return;
      }
      if (Math.abs(moveX) < DRAG_START_PX) return;
      p.dragging = true;
      setDragging(true);
      e.currentTarget.setPointerCapture(e.pointerId);
    }
    setDx(moveX);
  };

  const onPointerEnd = (e: PointerEvent<HTMLDivElement>) => {
    const p = press.current;
    press.current = null;
    if (!p || p.id !== e.pointerId || !p.dragging) return;
    setDragging(false);
    justDragged.current = true;
    window.setTimeout(() => (justDragged.current = false), 0);
    const width = e.currentTarget.offsetWidth || 1;
    if (Math.abs(dx) > Math.min(100, width * 0.25)) next(dx < 0 ? -1 : 1);
    else setDx(0);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "ArrowRight") {
      e.preventDefault();
      next(-1);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      previous();
    }
  };

  /** Where each card sits: the top one follows the finger, the rest step down behind it. */
  const styleFor = (position: number): CSSProperties => {
    if (position === 0) {
      const x = leaving ? `${leaving * 120}%` : `${dx}px`;
      const turn = leaving ? leaving * 12 : dx * 0.04;
      return { transform: `translateX(${x}) rotate(${turn}deg)`, opacity: leaving ? 0 : 1, zIndex: count };
    }
    const step = Math.min(position, VISIBLE - 1);
    return {
      transform: `translateY(${step * STEP_PX}px) scale(${1 - step * STEP_SCALE})`,
      opacity: position < VISIBLE ? 1 : 0,
      zIndex: count - position,
    };
  };

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col items-center gap-6 lg:max-w-none">
      <div
        role="region"
        aria-roledescription="carousel"
        aria-label={t.deckLabel}
        tabIndex={0}
        onKeyDown={onKeyDown}
        className="grid w-full rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
        style={{ paddingBottom: (Math.min(count, VISIBLE) - 1) * STEP_PX }}
      >
        {reviews.map((review, i) => {
          const position = (i - index + count) % count;
          const top = position === 0;
          return (
            <div
              key={review.id}
              aria-hidden={!top}
              inert={!top}
              role="group"
              aria-roledescription="slide"
              aria-label={t.position(i + 1, count)}
              onPointerDown={top ? onPointerDown : undefined}
              onPointerMove={top ? onPointerMove : undefined}
              onPointerUp={top ? onPointerEnd : undefined}
              onPointerCancel={top ? onPointerEnd : undefined}
              onClickCapture={(e) => {
                if (justDragged.current) {
                  e.preventDefault();
                  e.stopPropagation();
                }
              }}
              style={styleFor(position)}
              className={cn(
                "origin-bottom [grid-area:1/1] select-none",
                top && count > 1 && "cursor-grab touch-pan-y",
                dragging && top ? "cursor-grabbing" : "transition-[transform,opacity] duration-(--duration-slow) ease-out-strong motion-reduce:transition-none",
              )}
            >
              <ReviewCard review={review} onOpen={() => setOpen(review)} />
            </div>
          );
        })}
      </div>

      {count > 1 && (
        <div className="flex items-center gap-4">
          <Button variant="outline" size="icon" aria-label={t.previous} onClick={previous}>
            <ChevronLeftIcon className="size-5" aria-hidden="true" />
          </Button>
          <p className="min-w-16 text-center text-sm text-muted tabular-nums" aria-live="polite">
            {t.position(index + 1, count)}
          </p>
          <Button variant="outline" size="icon" aria-label={t.next} onClick={() => next(-1)}>
            <ChevronRightIcon className="size-5" aria-hidden="true" />
          </Button>
        </div>
      )}

      <ReviewDialog review={open} onClose={() => setOpen(null)} />
    </div>
  );
}
