"use client";

import { useState } from "react";
import { tripPhotoSrc } from "@/api/trips";
import { Button, Card, ConfirmModal, EmptyState, ErrorState, ImageIcon, NewTabLink, Skeleton, Switch } from "@/components/ui";
import { content } from "@/content";
import { formatPhp } from "@/lib/currency";
import { listOf, type Trip } from "@/lib/trips";
import { useAdminTrips, useTripMutations } from "../hooks/use-trips";
import { TripForm } from "./trip-form";

const t = content.admin.website.trips;
const LISTS = ["transfers", "tours"] as const;

/**
 * Website editor → Tours & transfers: the trips on the Tours & Transfers page, in its two lists. Staff switch
 * each one on or off for the website (like the renter photos), move it up or down its list, delete it, or
 * open it to change everything its page shows (./trip-form.tsx). Changes show straight away.
 */
export function TripsEditor() {
  const { data, isError, refetch } = useAdminTrips();
  const { setPublished, reorder, remove } = useTripMutations();
  const [editing, setEditing] = useState<Trip | "new" | null>(null);
  const [deleting, setDeleting] = useState<Trip | null>(null);

  if (editing) {
    // The trip as last loaded, so a save shows its saved state.
    const trip = editing === "new" ? null : (data?.find((item) => item.id === editing.id) ?? editing);
    return (
      <TripForm
        key={trip?.id ?? "new"}
        trip={trip}
        onClose={() => setEditing(null)}
        onCreated={(created) => setEditing(created)}
      />
    );
  }

  /** Swaps a trip with the one before (-1) or after (+1) it in its own list, and saves the whole order. */
  function move(trip: Trip, by: -1 | 1) {
    if (!data) return;
    const ids = data.map((item) => item.id);
    const list = data.filter((item) => listOf(item.kind) === listOf(trip.kind));
    const neighbour = list[list.findIndex((item) => item.id === trip.id) + by];
    if (!neighbour) return;
    const from = ids.indexOf(trip.id);
    const to = ids.indexOf(neighbour.id);
    [ids[from], ids[to]] = [ids[to], ids[from]];
    reorder.mutate(ids);
  }

  return (
    <Card as="section" aria-labelledby="trips-title" className="max-w-5xl gap-5 p-5 md:p-6">
      <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
        <div className="flex flex-col gap-1">
          <h2 id="trips-title" className="text-xl">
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
        LISTS.map((listId) => {
          const list = data.filter((trip) => listOf(trip.kind) === listId);
          return (
            <section key={listId} aria-labelledby={`trips-${listId}`} className="flex flex-col gap-3">
              <h3 id={`trips-${listId}`} className="text-base font-semibold">
                {t.lists[listId]}
              </h3>
              {list.length === 0 ? (
                <p className="text-sm text-muted">{t.listEmpty}</p>
              ) : (
                <ol className="flex flex-col gap-2">
                  {list.map((trip, index) => {
                    const photo = trip.photos[0];
                    return (
                      <li
                        key={trip.id}
                        className="flex flex-col gap-3 rounded-md border border-border p-3 sm:flex-row sm:items-center"
                      >
                        <div className="flex min-w-0 flex-1 items-center gap-3">
                          <div className="grid h-14 w-20 shrink-0 place-items-center overflow-hidden rounded-sm border border-border bg-surface-muted">
                            {photo ? (
                              // eslint-disable-next-line @next/next/no-img-element -- the trip's own photo, shown as it is
                              <img
                                src={tripPhotoSrc(photo)}
                                alt=""
                                className="size-full object-cover"
                                style={{ objectPosition: photo.focus || undefined }}
                              />
                            ) : (
                              <ImageIcon className="size-5 text-muted" aria-label={t.noPhoto} />
                            )}
                          </div>
                          <div className="flex min-w-0 flex-col">
                            <span className="truncate font-semibold">{trip.name}</span>
                            <span className="text-sm text-muted">
                              {formatPhp(trip.price)} {trip.unit}
                              {trip.kind === "hire" && ` · ${content.tourDetail.kind.hire}`}
                            </span>
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <div className="mr-2 flex items-center gap-2">
                            <Switch
                              aria-label={t.showSwitch(trip.name)}
                              checked={trip.published}
                              disabled={setPublished.isPending}
                              onCheckedChange={(published) => setPublished.mutate({ id: trip.id, published })}
                            />
                            <span className="w-14 text-sm">{trip.published ? t.shown : t.hidden}</span>
                          </div>
                          <Button
                            size="sm"
                            variant="ghost"
                            aria-label={t.moveUp(trip.name)}
                            disabled={index === 0 || reorder.isPending}
                            onClick={() => move(trip, -1)}
                          >
                            {t.up}
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            aria-label={t.moveDown(trip.name)}
                            disabled={index === list.length - 1 || reorder.isPending}
                            onClick={() => move(trip, 1)}
                          >
                            {t.down}
                          </Button>
                          <Button size="sm" variant="outline" aria-label={t.editLabel(trip.name)} onClick={() => setEditing(trip)}>
                            {t.edit}
                          </Button>
                          <Button size="sm" variant="ghost" className="text-danger" aria-label={t.deleteLabel(trip.name)} onClick={() => setDeleting(trip)}>
                            {t.delete}
                          </Button>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              )}
            </section>
          );
        })
      )}

      <NewTabLink href="/special-offers" className="self-start text-sm">
        {t.viewList}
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
