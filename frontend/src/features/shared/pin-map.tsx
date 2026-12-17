"use client";

import "leaflet/dist/leaflet.css";
import "leaflet-gesture-handling/dist/leaflet-gesture-handling.css";
import { useEffect, useRef, useState } from "react";
import { content } from "@/content";
import { cn } from "@/lib/cn";
import type { GeoPoint } from "@/lib/delivery";
import { createPinMap, googleMapsLink, MAPS_API_KEY } from "@/lib/maps";

const t = content.places;

/**
 * A spot on a small map (when there is a maps API key and the map loads), with a link that opens
 * it in Google Maps: the pin a customer put on a booking, or the office on the Contact page. To look at
 * only: the pin cannot be moved. `linkLabel` replaces the link's text (by default it names the coordinates).
 */
export function PinMap({
  label,
  point,
  linkLabel,
  mapClassName,
}: {
  label: string;
  point: GeoPoint;
  linkLabel?: string;
  /** The map's size, e.g. "aspect-video" (by default a strip about 14rem high). */
  mapClassName?: string;
}) {
  const container = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  const { lat, lng } = point;

  useEffect(() => {
    if (!MAPS_API_KEY) return;
    const drawing = new AbortController();
    let created: { destroy: () => void } | null = null;
    createPinMap(container.current!, { label: t.pinTitle, position: { lat, lng }, signal: drawing.signal })
      .then((made) => {
        created = made;
      })
      .catch((error) => {
        if (drawing.signal.aborted) return;
        console.warn("Could not show the map", error);
        setFailed(true);
      });
    return () => {
      drawing.abort();
      created?.destroy();
    };
  }, [lat, lng]);

  return (
    <div className="mb-2 flex flex-col gap-1.5">
      {MAPS_API_KEY && !failed && (
        <div
          ref={container}
          role="region"
          aria-label={label}
          className={cn(
            "w-full overflow-hidden rounded-md border border-border-strong bg-surface-muted",
            mapClassName ?? "h-48 sm:h-56",
          )}
        />
      )}
      <a
        href={googleMapsLink(point)}
        target="_blank"
        rel="noopener noreferrer"
        className="w-fit text-sm font-normal text-link underline underline-offset-4 hover:no-underline"
      >
        {linkLabel ?? t.openPin(`${lat.toFixed(6)}, ${lng.toFixed(6)}`)}
      </a>
    </div>
  );
}
