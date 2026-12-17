"use client";

import { useState } from "react";
import {
  Button,
  ConfirmModal,
  EmptyState,
  ErrorState,
  ImageIcon,
  Skeleton,
  StarRating,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui";
import { content } from "@/content";
import { useAuth } from "@/features/auth/hooks/use-auth";
import { formatDate } from "@/lib/dates";
import type { Review } from "@/types";
import { useAdminReviews, useReviewMutations, useSetReviewPublished } from "../hooks/use-reviews";
import { AddReviewModal } from "./add-review-modal";

const t = content.admin.reviews;

/** Admin list of every review, each with a show / hide switch for the public website. Staff can add their own. */
export function ReviewList() {
  const { data, isError, refetch } = useAdminReviews();
  const setPublished = useSetReviewPublished();
  const { remove } = useReviewMutations();
  const [adding, setAdding] = useState(false);
  const [deleting, setDeleting] = useState<Review | null>(null);
  const { can } = useAuth();
  const canManage = can("manage_reviews");

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div className="flex flex-col gap-2">
          <h1>{t.title}</h1>
          <p className="text-lg text-muted">{t.description}</p>
        </div>
        {can("add_reviews") && (
          <Button className="self-start md:self-auto" onClick={() => setAdding(true)}>
            {t.add.button}
          </Button>
        )}
      </div>

      {isError && !data ? (
        <ErrorState onRetry={() => refetch()} />
      ) : !data ? (
        <div className="flex flex-col gap-2" aria-hidden="true">
          {Array.from({ length: 5 }, (_, i) => (
            <Skeleton key={i} className="h-12" />
          ))}
        </div>
      ) : data.length === 0 ? (
        <EmptyState title={t.emptyTitle} description={t.emptyDescription} />
      ) : (
        <Table label={t.title} variant="striped">
          <TableHeader>
            <TableRow>
              <TableHead>{t.columns.photo}</TableHead>
              <TableHead>{t.columns.customer}</TableHead>
              <TableHead>{t.columns.rating}</TableHead>
              <TableHead>{t.columns.comment}</TableHead>
              <TableHead>{t.columns.reference}</TableHead>
              <TableHead>{t.columns.date}</TableHead>
              <TableHead>{t.columns.show}</TableHead>
              <TableHead>
                <span className="sr-only">{t.columns.actions}</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.map((review) => (
              <TableRow key={review.id}>
                <TableCell>
                  <div className="grid size-16 place-items-center overflow-hidden rounded-md border border-border bg-surface-muted">
                    {review.photoUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element -- staff's own photo from Supabase Storage, shown as it is
                      <img src={review.photoUrl} alt={t.photoAlt(review.name)} className="size-full object-cover" />
                    ) : (
                      <>
                        <ImageIcon className="size-5 text-muted" aria-hidden="true" />
                        <span className="sr-only">{t.noPhoto}</span>
                      </>
                    )}
                  </div>
                </TableCell>
                <TableCell className="font-medium">{review.name}</TableCell>
                <TableCell>
                  <StarRating value={review.rating} />
                </TableCell>
                <TableCell className="min-w-64 whitespace-normal">{review.comment}</TableCell>
                <TableCell>
                  {review.bookingReference ?? (
                    <span className="text-muted">{review.fromWebsite ? t.noReference : t.addedByStaff}</span>
                  )}
                </TableCell>
                <TableCell>{formatDate(review.createdAt)}</TableCell>
                <TableCell>
                  <div className="flex items-center gap-2">
                    <Switch
                      aria-label={t.showSwitch(review.name)}
                      checked={review.published}
                      disabled={!canManage || setPublished.isPending}
                      onCheckedChange={(published) => setPublished.mutate({ id: review.id, published })}
                    />
                    <span className="text-sm">{review.published ? t.shown : t.hidden}</span>
                  </div>
                </TableCell>
                <TableCell>
                  {canManage && (
                    <Button variant="ghost" size="sm" aria-label={t.deleteLabel(review.name)} onClick={() => setDeleting(review)}>
                      {t.delete}
                    </Button>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}

      <AddReviewModal open={adding} onOpenChange={setAdding} />
      <ConfirmModal
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={t.deleteTitle(deleting?.name ?? "")}
        description={t.deleteDescription}
        confirmLabel={t.delete}
        cancelLabel={content.admin.common.cancel}
        loading={remove.isPending}
        onConfirm={() => deleting && remove.mutate(deleting.id, { onSettled: () => setDeleting(null) })}
      />
    </div>
  );
}
