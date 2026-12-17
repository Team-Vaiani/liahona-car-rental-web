"use client";

import { ErrorState, Reveal, Skeleton } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { Vehicle } from "@/types";
import { useFeaturedVehicles } from "../hooks/use-vehicles";
import { VehicleCard } from "./vehicle-card";

/**
 * Home page vehicles: the staff's picks as an even row of catalog cards (three or four across on wide screens,
 * two on tablets, one on phones), in the order staff set. Starts with the server's list, then refreshes from the data layer.
 */
export function FeaturedVehicles({ initialData }: { initialData: Vehicle[] }) {
  const { data, isError, refetch } = useFeaturedVehicles(initialData);

  if (isError && !data) return <ErrorState onRetry={() => refetch()} />;
  if (!data) {
    return (
      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3" aria-hidden="true">
        <Skeleton className="h-96" />
        <Skeleton className="h-96" />
        <Skeleton className="h-96 max-lg:hidden" />
      </div>
    );
  }
  if (data.length === 0) return null;

  return (
    // Four (or eight) picks sit four across, so the last row is never one card on its own.
    <Reveal as="ul" className={cn("grid gap-5 sm:grid-cols-2", data.length % 4 === 0 ? "lg:grid-cols-4" : "lg:grid-cols-3")}>
      {data.map((vehicle) => (
        <li key={vehicle.id} data-reveal-item="">
          <VehicleCard vehicle={vehicle} />
        </li>
      ))}
    </Reveal>
  );
}
