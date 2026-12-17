"use client";

import { ArrowLink, EmptyState, ErrorState, Reveal, Section, Skeleton, StarIcon, StarRating } from "@/components/ui";
import { content } from "@/content";
import { usePublishedReviews } from "../hooks/use-reviews";
import { ReviewDeck } from "./review-deck";

const t = content.home.reviews;
/** Reviews in the home page's pile, newest first. Every review is on /reviews. */
const HOME_COUNT = 8;

/**
 * Home page section: the newest reviews staff chose to show, as a pile of cards visitors swipe through, with links to every
 * review (/reviews) and to the review form (/review).
 */
export function PublicReviews() {
  const { data, isError, refetch } = usePublishedReviews();
  const all = data ?? [];
  const hasReviews = all.length > 0;
  const average = hasReviews ? all.reduce((sum, review) => sum + review.rating, 0) / all.length : 0;
  const averageText = average.toFixed(1);
  /** How many reviews gave each star rating, 5 down to 1. */
  const breakdown = [5, 4, 3, 2, 1].map((stars) => ({
    stars,
    count: all.filter((review) => Math.round(review.rating) === stars).length,
  }));

  /**
   * Heading, average rating, then the links. On desktop it becomes the column beside the pile.
   */
  const header = (
    <div className="flex flex-col gap-5 lg:gap-8">
      <div className="flex flex-col gap-3">
        <p className="flex items-center gap-3">
          <span aria-hidden="true" className="h-0.5 w-10 rounded-full bg-accent" />
          <span className="eyebrow text-price">{t.eyebrow}</span>
        </p>
        <h2 id="reviews-heading" className="text-3xl md:text-4xl">{t.title}</h2>
        <p className="text-muted lg:text-lg">{t.description}</p>
      </div>
      {hasReviews && (
        <div className="flex items-center gap-6 sm:gap-10">
          {/* The average: number, stars and how many reviews it comes from. */}
          <div className="flex shrink-0 flex-col gap-1.5" role="img" aria-label={t.averageLabel(averageText)}>
            <span className="font-heading text-5xl leading-none font-bold text-foreground tabular-nums">
              {averageText}
            </span>
            <StarRating value={Math.round(average)} className="[&_svg]:size-4" />
            <span className="text-sm text-muted">{t.basedOn(all.length)}</span>
          </div>
          {/* One bar per star rating, 5 to 1, filled by its share of the reviews. */}
          <ul aria-label={t.breakdownLabel} className="flex max-w-xs min-w-0 flex-1 flex-col gap-1.5">
            {breakdown.map(({ stars, count }) => (
              <li key={stars} aria-label={t.breakdownRow(stars, count)} className="flex items-center gap-2 text-sm">
                <span aria-hidden="true" className="flex w-7 shrink-0 items-center gap-0.5 text-muted tabular-nums">
                  {stars}
                  <StarIcon filled className="size-3 text-price" />
                </span>
                <span aria-hidden="true" className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-foreground/10">
                  <span
                    className="block h-full rounded-full bg-price"
                    style={{ width: `${(count / all.length) * 100}%` }}
                  />
                </span>
                <span aria-hidden="true" className="w-5 shrink-0 text-right text-muted tabular-nums">
                  {count}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-x-6 gap-y-1">
        {hasReviews && <ArrowLink href="/reviews">{t.viewAll}</ArrowLink>}
        <ArrowLink href="/review">{t.write}</ArrowLink>
      </div>
    </div>
  );

  if (isError && !data) {
    return (
      <Section aria-labelledby="reviews-heading">
        <div className="flex flex-col gap-8">
          {header}
          <ErrorState title={t.errorTitle} onRetry={() => refetch()} />
        </div>
      </Section>
    );
  }

  if (!data || data.length === 0) {
    return (
      <Section aria-labelledby="reviews-heading">
        <div className="flex flex-col gap-8">
          {header}
          {!data ? (
            <Skeleton className="mx-auto h-60 w-full max-w-2xl" aria-hidden="true" />
          ) : (
            <EmptyState title={t.emptyTitle} description={t.emptyDescription} />
          )}
        </div>
      </Section>
    );
  }

  return (
    <Section aria-labelledby="reviews-heading">
      {/* Phones and tablets: heading over the pile. Desktop: heading, rating and links in a column beside it. */}
      <Reveal className="flex flex-col gap-8 lg:grid lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-center lg:gap-16">
        {header}
        <div data-reveal-item="">
          <ReviewDeck reviews={data.slice(0, HOME_COUNT)} />
        </div>
      </Reveal>
    </Section>
  );
}
