"use client";

import { useState } from "react";
import { sortFeatured } from "@/api/vehicles";
import { Badge, Button, Card, ErrorState, ImageIcon, NewTabLink, Skeleton } from "@/components/ui";
import { content } from "@/content";
import type { Vehicle } from "@/types";
import { useAdminVehicles, useVehicleMutations } from "../hooks/use-vehicle-editor";

const t = content.admin.website.featured;

/** The featured cars' ids, in their home page order. */
const featuredIds = (vehicles: Vehicle[]) => sortFeatured(vehicles.filter((v) => v.featured)).map((v) => v.id);

/**
 * Website editor → Featured Vehicles: which cars the home page features, and in what order (the first gets
 * the large card). Staff add and remove cars and move them up or down, then save the whole pick at once.
 * Needs only "Manage featured vehicles", so it never changes the cars themselves.
 */
export function FeaturedVehiclesEditor() {
  const { data, isError, refetch } = useAdminVehicles();

  if (isError && !data) return <ErrorState onRetry={() => refetch()} />;
  if (!data) {
    return (
      <div className="flex max-w-5xl flex-col gap-3" aria-hidden="true">
        <Skeleton className="h-24" />
        <Skeleton className="h-64" />
      </div>
    );
  }
  // Rebuilt when the saved pick changes, so a save (or someone else's) starts the draft again.
  return <PickEditor key={featuredIds(data).join()} vehicles={data} />;
}

function PickEditor({ vehicles }: { vehicles: Vehicle[] }) {
  const { feature } = useVehicleMutations();
  const saved = featuredIds(vehicles);
  const [picked, setPicked] = useState<string[]>(saved);

  const byId = new Map(vehicles.map((v) => [v.id, v]));
  const pickedVehicles = picked.map((id) => byId.get(id)).filter((v): v is Vehicle => v !== undefined);
  // Inactive cars are hidden from the website, so they are not offered.
  const others = vehicles.filter((v) => !picked.includes(v.id) && v.status !== "inactive");
  const dirty = picked.join() !== saved.join();

  function move(index: number, by: -1 | 1) {
    const next = [...picked];
    [next[index], next[index + by]] = [next[index + by], next[index]];
    setPicked(next);
  }

  return (
    <div className="flex max-w-5xl flex-col gap-6">
      <Card as="section" aria-labelledby="featured-picked" className="gap-5 p-5 md:p-6">
        <div className="flex flex-col gap-1">
          <h2 id="featured-picked" className="text-xl">
            {t.title}
          </h2>
          <p className="max-w-narrow text-muted">{t.description}</p>
        </div>

        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-base font-semibold">
            {t.pickedTitle} <span className="font-normal text-muted">· {t.count(pickedVehicles.length)}</span>
          </h3>
          <p className="text-sm text-muted">{t.layoutHint}</p>
        </div>

        {pickedVehicles.length === 0 ? (
          <p className="rounded-md border border-dashed border-border p-4 text-sm text-muted">{t.pickedEmpty}</p>
        ) : (
          <ol className="flex flex-col gap-2">
            {pickedVehicles.map((vehicle, index) => (
              <li
                key={vehicle.id}
                className="flex flex-col gap-3 rounded-md border border-border p-3 sm:flex-row sm:items-center"
              >
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <span className="w-6 shrink-0 text-center text-lg font-semibold tabular-nums text-muted">{index + 1}</span>
                  <VehicleThumb vehicle={vehicle} />
                  <div className="flex min-w-0 flex-col gap-1">
                    <span className="truncate font-semibold">{vehicle.name}</span>
                    {vehicle.status === "inactive" ? (
                      <span className="text-sm text-warning">{t.hiddenNote}</span>
                    ) : (
                      <span className="text-sm text-muted">{content.enums.vehicleCategory[vehicle.category]}</span>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {index === 0 && (
                    <Badge variant="outline" className="mr-2">
                      {t.lead}
                    </Badge>
                  )}
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={t.moveUp(vehicle.name)}
                    disabled={index === 0 || feature.isPending}
                    onClick={() => move(index, -1)}
                  >
                    {t.up}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={t.moveDown(vehicle.name)}
                    disabled={index === pickedVehicles.length - 1 || feature.isPending}
                    onClick={() => move(index, 1)}
                  >
                    {t.down}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-danger"
                    aria-label={t.removeLabel(vehicle.name)}
                    disabled={feature.isPending}
                    onClick={() => setPicked(picked.filter((id) => id !== vehicle.id))}
                  >
                    {t.remove}
                  </Button>
                </div>
              </li>
            ))}
          </ol>
        )}
      </Card>

      <Card as="section" aria-labelledby="featured-others" className="gap-5 p-5 md:p-6">
        <h3 id="featured-others" className="text-base font-semibold">
          {t.othersTitle}
        </h3>
        {others.length === 0 ? (
          <p className="text-sm text-muted">{t.othersEmpty}</p>
        ) : (
          <ul className="grid gap-2 sm:grid-cols-2">
            {others.map((vehicle) => (
              <li key={vehicle.id} className="flex min-w-0 items-center gap-3 rounded-md border border-border p-3">
                <VehicleThumb vehicle={vehicle} />
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className="font-semibold break-words">{vehicle.name}</span>
                  <span className="text-sm text-muted">{content.enums.vehicleCategory[vehicle.category]}</span>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  aria-label={t.addLabel(vehicle.name)}
                  disabled={feature.isPending}
                  onClick={() => setPicked([...picked, vehicle.id])}
                >
                  {t.add}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <div className="sticky bottom-0 z-10 -mx-4 flex flex-wrap items-center gap-3 border-t border-border bg-background px-4 py-3">
        <Button loading={feature.isPending} disabled={!dirty} onClick={() => feature.mutate(picked)}>
          {t.save}
        </Button>
        <Button variant="outline" disabled={!dirty || feature.isPending} onClick={() => setPicked(saved)}>
          {t.discard}
        </Button>
        {dirty && <p className="text-sm text-muted">{t.unsaved}</p>}
        <NewTabLink href="/" className="ml-auto text-sm">
          {t.viewPage}
        </NewTabLink>
      </div>
    </div>
  );
}

function VehicleThumb({ vehicle }: { vehicle: Vehicle }) {
  const photo = vehicle.images[0];
  return (
    <div className="vehicle-stage grid h-14 w-20 shrink-0 place-items-center overflow-hidden rounded-sm border border-border">
      {photo?.src ? (
        // eslint-disable-next-line @next/next/no-img-element -- a small preview of the vehicle's own photo
        <img src={photo.src} alt="" className="size-full object-contain" />
      ) : (
        <ImageIcon className="size-5 text-muted" aria-label={t.noPhoto} />
      )}
    </div>
  );
}
