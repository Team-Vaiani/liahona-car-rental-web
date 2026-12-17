"use client";

import { useState } from "react";
import { Badge, Button, Card, ConfirmModal, EmptyState, ErrorState, ImageIcon, NewTabLink, Skeleton, type BadgeVariant } from "@/components/ui";
import { content } from "@/content";
import type { VehicleStatus } from "@/lib/constants";
import { formatPhp } from "@/lib/currency";
import type { Vehicle } from "@/types";
import { useAdminVehicles, useVehicleMutations } from "../hooks/use-vehicle-editor";
import { VehicleForm } from "./vehicle-form";
import { VehicleTagsEditor } from "./vehicle-tags-editor";

const t = content.admin.website.vehicles;

const STATUS_BADGE: Record<VehicleStatus, BadgeVariant> = {
  available: "success",
  maintenance: "warning",
  inactive: "neutral",
};

/**
 * Website editor → Vehicles: the vehicle types on the Vehicles page, in the catalog's order. Staff move each
 * one up or down, delete it, or open it to change everything its page shows (./vehicle-form.tsx): name,
 * daily rate, seats, tags, details, description and photos. Changes show straight away. Under the list, the
 * tags the cars can have (./vehicle-tags-editor.tsx).
 */
export function VehiclesEditor() {
  const { data, isError, refetch } = useAdminVehicles();
  const { reorder, remove } = useVehicleMutations();
  const [editing, setEditing] = useState<Vehicle | "new" | null>(null);
  const [deleting, setDeleting] = useState<Vehicle | null>(null);

  if (editing) {
    // The vehicle as last loaded, so a save shows its saved state.
    const vehicle = editing === "new" ? null : (data?.find((item) => item.id === editing.id) ?? editing);
    return (
      <VehicleForm
        key={vehicle?.id ?? "new"}
        vehicle={vehicle}
        onClose={() => setEditing(null)}
        onCreated={(created) => setEditing(created)}
      />
    );
  }

  /** Swaps a vehicle with the one before (-1) or after (+1) it, and saves the whole order. */
  function move(index: number, by: -1 | 1) {
    if (!data) return;
    const ids = data.map((item) => item.id);
    [ids[index], ids[index + by]] = [ids[index + by], ids[index]];
    reorder.mutate(ids);
  }

  return (
    <div className="flex flex-col gap-6">
      <Card as="section" aria-labelledby="vehicles-title" className="max-w-5xl gap-5 p-5 md:p-6">
        <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
          <div className="flex flex-col gap-1">
            <h2 id="vehicles-title" className="text-xl">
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
            {data.map((vehicle, index) => {
              const photo = vehicle.images[0];
              return (
                <li key={vehicle.id} className="flex flex-col gap-3 rounded-md border border-border p-3 sm:flex-row sm:items-center">
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <div className="vehicle-stage grid h-14 w-20 shrink-0 place-items-center overflow-hidden rounded-sm border border-border">
                      {photo?.src ? (
                        // eslint-disable-next-line @next/next/no-img-element -- a small preview of the vehicle's own photo
                        <img src={photo.src} alt="" className="size-full object-contain" />
                      ) : (
                        <ImageIcon className="size-5 text-muted" aria-label={t.noPhoto} />
                      )}
                    </div>
                    <div className="flex min-w-0 flex-col gap-1">
                      <span className="truncate font-semibold">{vehicle.name}</span>
                      <span className="text-sm text-muted">
                        {formatPhp(vehicle.pricePerDay)} {content.vehicleDetail.perDay}
                        {vehicle.seats !== undefined && ` · ${t.seats(vehicle.seats)}`}
                        {vehicle.featured && ` · ${t.featured}`}
                      </span>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant={STATUS_BADGE[vehicle.status]} className="mr-2">
                      {content.enums.vehicleStatus[vehicle.status]}
                    </Badge>
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-label={t.moveUp(vehicle.name)}
                      disabled={index === 0 || reorder.isPending}
                      onClick={() => move(index, -1)}
                    >
                      {t.up}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-label={t.moveDown(vehicle.name)}
                      disabled={index === data.length - 1 || reorder.isPending}
                      onClick={() => move(index, 1)}
                    >
                      {t.down}
                    </Button>
                    <Button size="sm" variant="outline" aria-label={t.editLabel(vehicle.name)} onClick={() => setEditing(vehicle)}>
                      {t.edit}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-danger"
                      aria-label={t.deleteLabel(vehicle.name)}
                      onClick={() => setDeleting(vehicle)}
                    >
                      {t.delete}
                    </Button>
                  </div>
                </li>
              );
            })}
          </ol>
        )}

        <NewTabLink href="/vehicles" className="self-start text-sm">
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

      <VehicleTagsEditor vehicles={data} />
    </div>
  );
}
