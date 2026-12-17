"use client";

import "leaflet/dist/leaflet.css";
import "leaflet-gesture-handling/dist/leaflet-gesture-handling.css";
import { useEffect, useRef, useState } from "react";
import { content } from "@/content";
import type { GeoPoint } from "@/lib/delivery";
import { createPlaceMap, type PlaceMap } from "@/lib/maps";

const t = content.places;

/**
 * The map above a location field: tapping it (or dragging the pin) picks a spot, and `pin` shows the
 * place chosen in the field. Disappears if the map cannot be loaded; the field still works.
 */
export function LocationMap({
  label,
  pin,
  locating,
  onPick,
}: {
  /** Names the map for screen readers, e.g. "Map: Pick-up location". */
  label: string;
  pin: GeoPoint | null;
  /** True while the address of a tapped spot is being looked up. */
  locating: boolean;
  onPick: (position: GeoPoint) => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<PlaceMap | null>(null);
  const latest = useRef({ pin, onPick });
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    latest.current = { pin, onPick };
  });

  useEffect(() => {
    const drawing = new AbortController();
    let created: PlaceMap | null = null;
    createPlaceMap(container.current!, {
      label: t.pinTitle,
      onPick: (position) => latest.current.onPick(position),
      signal: drawing.signal,
    })
      .then((made) => {
        created = made;
        map.current = made;
        made.setPin(latest.current.pin);
      })
      .catch((error) => {
        if (drawing.signal.aborted) return;
        console.warn("Could not show the map", error);
        setFailed(true);
      });
    return () => {
      drawing.abort();
      created?.destroy();
      map.current = null;
    };
  }, []);

  useEffect(() => {
    map.current?.setPin(pin);
  }, [pin]);

  if (failed) return null;
  return (
    <div className="flex flex-col gap-1.5">
      <div
        ref={container}
        role="region"
        aria-label={label}
        className="h-56 w-full overflow-hidden rounded-md border border-border-strong bg-surface-muted sm:h-64"
      />
      <p className="text-sm text-muted" aria-live="polite">
        {locating ? t.mapLocating : t.mapHint}
      </p>
    </div>
  );
}
