"use client";

import { useEffect, useRef, useState } from "react";
import { Button, Card, Media, Modal, StarRating } from "@/components/ui";
import { content } from "@/content";
import { formatDate } from "@/lib/dates";
import { cn } from "@/lib/cn";
import type { PublicReview } from "@/types";

const t = content.home.reviews;

/** The reviewer's first letter in a round tile, like the avatar on a marketplace review. */
function Avatar({ name }: { name: string }) {
  return (
    <span
      aria-hidden="true"
      className="grid size-10 shrink-0 place-items-center rounded-full border border-border bg-surface-muted font-heading text-base font-bold text-foreground uppercase"
    >
      {name.trim().charAt(0) || "?"}
    </span>
  );
}

/** Whether a line-clamped paragraph is hiding text, kept current as the card resizes. */
function useClamped<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [clamped, setClamped] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const check = () => setClamped(el.scrollHeight > el.clientHeight + 1);
    check();
    const observer = "ResizeObserver" in window ? new ResizeObserver(check) : null;
    observer?.observe(el);
    return () => observer?.disconnect();
  }, []);
  return [ref, clamped] as const;
}

/**
 * One review: who and when with the stars across the top, the review cut at
 * four lines, and a fixed square thumbnail of the photo beside it (cropped to fit the square). The whole review
 * and the whole, uncropped photo open in a dialog from "Read more" or the thumbnail.
 * Cards stack in one column on every screen, so each card fits its own review and a short one leaves no empty space.
 */
export function ReviewCard({ review, onOpen }: { review: PublicReview; onOpen: () => void }) {
  const [textRef, clamped] = useClamped<HTMLParagraphElement>();
  const alt = t.photoAlt(review.name);

  return (
    <Card as="figure" className="h-full gap-3 p-5 md:p-6">
      <figcaption className="flex items-center gap-3">
        <Avatar name={review.name} />
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="truncate font-semibold text-foreground">{review.name}</span>
          <span className="text-sm text-muted">{formatDate(review.createdAt)}</span>
        </div>
        <StarRating value={review.rating} className="shrink-0 [&_svg]:size-4" />
      </figcaption>

      <div className="flex items-start gap-4">
        <blockquote className="min-w-0 flex-1">
          <p ref={textRef} className="line-clamp-4 text-base leading-relaxed text-foreground">
            {review.comment}
          </p>
        </blockquote>
        {review.photoUrl && (
          <button
            type="button"
            onClick={onOpen}
            aria-label={t.viewPhoto(review.name)}
            className="group size-20 shrink-0 cursor-zoom-in rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring md:size-26"
          >
            <Media
              asset={{ src: review.photoUrl, alt, label: alt, ratio: "square" }}
              className="size-full"
              sizes="104px"
              zoom
              unoptimized
            />
          </button>
        )}
      </div>

      {/* "Read more", only on reviews cut short. */}
      {clamped && (
        <div className="mt-auto flex h-6 items-center">
          <Button variant="link" className="text-sm" onClick={onOpen}>
            {t.readMore}
          </Button>
        </div>
      )}
    </Card>
  );
}

/** The whole review, and its photo shown whole (never cropped), for the review a visitor opened. */
export function ReviewDialog({ review, onClose }: { review: PublicReview | null; onClose: () => void }) {
  const alt = review ? t.photoAlt(review.name) : "";
  return (
    <Modal open={review !== null} onOpenChange={(open) => !open && onClose()} title={review?.name ?? ""} size="lg">
      {review && (
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
            <StarRating value={review.rating} className="[&_svg]:size-4" />
            <span className="text-muted">{formatDate(review.createdAt)}</span>
          </div>
          <p className="text-base leading-relaxed text-foreground">{review.comment}</p>
          {review.photoUrl && (
            <Media
              asset={{ src: review.photoUrl, alt, label: alt, ratio: "photo" }}
              sizes="(min-width: 768px) 624px, 100vw"
              fit="contain"
              unoptimized
            />
          )}
        </div>
      )}
    </Modal>
  );
}

/**
 * Reviews stacked one per row (the review lists of marketplace apps): same text size, same photo
 * thumbnail size, each card as tall as its review. Used on the home page and on the all reviews page.
 */
export function ReviewGrid({ reviews, className }: { reviews: PublicReview[]; className?: string }) {
  const [open, setOpen] = useState<PublicReview | null>(null);
  return (
    <>
      <ul data-reveal-item="" className={cn("flex flex-col gap-4", className)}>
        {reviews.map((review) => (
          <li key={review.id}>
            <ReviewCard review={review} onOpen={() => setOpen(review)} />
          </li>
        ))}
      </ul>
      <ReviewDialog review={open} onClose={() => setOpen(null)} />
    </>
  );
}
