"use client";

import { useRef, useState } from "react";
import { ArrowLink, EmptyState, ErrorState, PageHeader, Pagination, Section, Skeleton } from "@/components/ui";
import { content } from "@/content";
import { usePublishedReviews } from "../hooks/use-reviews";
import { ReviewGrid } from "./review-cards";

const t = content.allReviews;
const home = content.home.reviews;
/** Reviews per page, stacked one per row. */
const PER_PAGE = 12;

/** Every review staff chose to show, newest first, stacked one per row like on the home page. */
export function AllReviews() {
  const { data, isError, refetch } = usePublishedReviews();
  const [page, setPage] = useState(1);
  const topRef = useRef<HTMLDivElement>(null);

  const pageCount = Math.max(1, Math.ceil((data?.length ?? 0) / PER_PAGE));
  const current = Math.min(page, pageCount);
  const shown = data?.slice((current - 1) * PER_PAGE, current * PER_PAGE) ?? [];

  const goTo = (next: number) => {
    setPage(next);
    topRef.current?.scrollIntoView({ block: "start" });
  };

  return (
    <Section>
      <div ref={topRef} className="flex scroll-mt-28 flex-col gap-8">
        <PageHeader
          title={t.title}
          description={t.description}
          actions={<ArrowLink href="/review">{home.write}</ArrowLink>}
        />

        {isError && !data ? (
          <ErrorState title={home.errorTitle} onRetry={() => refetch()} />
        ) : !data ? (
          <div className="flex flex-col gap-4" aria-hidden="true">
            <Skeleton className="h-40" />
            <Skeleton className="h-40" />
            <Skeleton className="h-40" />
          </div>
        ) : data.length === 0 ? (
          <EmptyState title={home.emptyTitle} description={home.emptyDescription} />
        ) : (
          <>
            <ReviewGrid reviews={shown} />
            <Pagination page={current} pageCount={pageCount} onPageChange={goTo} />
          </>
        )}
      </div>
    </Section>
  );
}
