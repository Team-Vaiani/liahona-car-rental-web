"use client";

import { useState } from "react";
import { pictureUrl } from "@/api/site-content";
import { Badge, Button, Card, ConfirmModal, EmptyState, ErrorState, ImageIcon, NewTabLink, Skeleton } from "@/components/ui";
import { content } from "@/content";
import { formatPhp } from "@/lib/currency";
import type { Tour } from "@/types";
import { useAdminTours, useTourMutations } from "../hooks/use-tours";
import { TourForm } from "./tour-form";

const t = content.admin.website.tours;

/** The photo that stands for a tour in the list: its card photo, or the first place's. */
const listPhoto = (tour: Tour) => tour.photo ?? tour.stops.find((stop) => stop.photo)?.photo ?? null;

/**
 * Website editor → Tours: the tours on the Tours page, in its order. Staff move each one up or down, delete it,
 * or open it to change what its card shows (./tour-form.tsx). Changes show straight away.
 */
export function ToursEditor() {
  const { data, isError, refetch } = useAdminTours();
  const { reorder, remove } = useTourMutations();
  const [editing, setEditing] = useState<Tour | "new" | null>(null);
  const [deleting, setDeleting] = useState<Tour | null>(null);

  if (editing) {
    // The tour as last loaded, so a save shows its saved state.
    const tour = editing === "new" ? null : (data?.find((item) => item.id === editing.id) ?? editing);
    return <TourForm key={tour?.id ?? "new"} tour={tour} onClose={() => setEditing(null)} onCreated={setEditing} />;
  }

  /** Swaps a tour with the one before (-1) or after (+1) it, and saves the whole order. */
  function move(index: number, by: -1 | 1) {
    if (!data) return;
    const ids = data.map((item) => item.id);
    [ids[index], ids[index + by]] = [ids[index + by], ids[index]];
    reorder.mutate(ids);
  }

  return (
    <Card as="section" aria-labelledby="tours-title" className="max-w-5xl gap-5 p-5 md:p-6">
      <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
        <div className="flex flex-col gap-1">
          <h2 id="tours-title" className="text-xl">
            {t.title}
          </h2>
          <p className="max-w-narrow text-muted">{t.description}</p>
        </div>
        <Button className="self-start" onClick={() => setEditing("new")}>
          {t.add}
        </Button>
      </div>

      {isError && !data ? (
        <ErrorState onRetry={() => refetch()} />
      ) : !data ? (
        <div className="flex flex-col gap-3" aria-hidden="true">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-20" />
          ))}
        </div>
      ) : data.length === 0 ? (
        <EmptyState title={t.emptyTitle} description={t.emptyDescription} />
      ) : (
        <ol className="flex flex-col gap-2">
          {data.map((tour, index) => {
            const src = pictureUrl(listPhoto(tour)?.file ?? null);
            return (
              <li key={tour.id} className="flex flex-col gap-3 rounded-md border border-border p-3 sm:flex-row sm:items-center">
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <div className="grid h-14 w-20 shrink-0 place-items-center overflow-hidden rounded-sm border border-border bg-placeholder">
                    {src ? (
                      // eslint-disable-next-line @next/next/no-img-element -- a small preview of the tour's own photo
                      <img src={src} alt="" className="size-full object-cover" />
                    ) : (
                      <ImageIcon className="size-5 text-muted" aria-label={content.admin.website.photo.none} />
                    )}
                  </div>
                  <div className="flex min-w-0 flex-col gap-1">
                    <span className="truncate font-semibold">{tour.name}</span>
                    <span className="text-sm text-muted">
                      {t.summary(tour.stops.length)} · {tour.price === null ? content.tours.noPrice : formatPhp(tour.price)}
                    </span>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant={tour.published ? "success" : "neutral"} className="mr-2">
                    {tour.published ? t.shown : t.hidden}
                  </Badge>
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={t.moveUp(tour.name)}
                    disabled={index === 0 || reorder.isPending}
                    onClick={() => move(index, -1)}
                  >
                    {t.up}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={t.moveDown(tour.name)}
                    disabled={index === data.length - 1 || reorder.isPending}
                    onClick={() => move(index, 1)}
                  >
                    {t.down}
                  </Button>
                  <Button size="sm" variant="outline" aria-label={t.editLabel(tour.name)} onClick={() => setEditing(tour)}>
                    {t.edit}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-danger"
                    aria-label={t.deleteLabel(tour.name)}
                    onClick={() => setDeleting(tour)}
                  >
                    {t.delete}
                  </Button>
                </div>
              </li>
            );
          })}
        </ol>
      )}

      <NewTabLink href="/tours" className="self-start text-sm">
        {t.viewPage}
      </NewTabLink>

      <ConfirmModal
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={t.deleteTitle}
        description={t.deleteDescription}
        confirmLabel={t.delete}
        cancelLabel={content.admin.common.cancel}
        loading={remove.isPending}
        onConfirm={() => deleting && remove.mutate(deleting.id, { onSettled: () => setDeleting(null) })}
      />
    </Card>
  );
}
