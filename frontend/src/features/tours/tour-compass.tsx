"use client";

import { useEffect, useRef, useState } from "react";
import { PauseIcon, PlayIcon } from "@/components/ui";
import { content } from "@/content";
import { cn } from "@/lib/cn";
import { runHomePanel } from "./compass/home-panel";
import type { CompassTour } from "./compass/places";
import { CompassPicture } from "./tours-journey";

const t = content.tours.compass;

/**
 * The home page's compass: it points to one tour after another and opens its photo (compass/home-panel.ts moves it).
 * The names under it go straight to a tour and stop it there, as the pause button does.
 */
export function TourCompass({ tours, className }: { tours: CompassTour[]; className?: string }) {
  const boxRef = useRef<HTMLDivElement>(null);
  const panel = useRef<ReturnType<typeof runHomePanel>>(null);
  const [current, setCurrent] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (!boxRef.current) return;
    const running = runHomePanel(boxRef.current, tours, setCurrent);
    panel.current = running;
    return () => running.stop();
  }, [tours]);
  useEffect(() => panel.current?.pause(paused), [paused, tours]);

  const tour = tours[Math.min(current, tours.length - 1)];
  return (
    <div role="group" aria-label={t.label} className={cn("min-w-0", className)}>
      <div ref={boxRef} className="tour-compass">
        <canvas aria-hidden="true" className="compass-canvas" />
        {tours.map(({ slug, photos }) => (
          <div key={slug} data-part="view" className="compass-view">
            <div className="absolute inset-0">
              <CompassPicture photo={photos[0]} sizes="(min-width: 64rem) 38vw, 90vw" />
            </div>
          </div>
        ))}
        <div className="tour-compass-foot">
          <p className="tour-compass-word">
            <strong>{tour.title}</strong>
            <span>{tour.direction}</span>
          </p>
          <button type="button" aria-label={paused ? t.play : t.pause} className="tour-compass-pause motion-reduce:hidden" onClick={() => setPaused(!paused)}>
            {paused ? <PlayIcon aria-hidden="true" className="size-4" /> : <PauseIcon aria-hidden="true" className="size-4" />}
          </button>
        </div>
      </div>
      <div className="tour-compass-tabs">
        {tours.map(({ slug, short }, index) => (
          <button
            key={slug}
            type="button"
            aria-pressed={index === current}
            data-current={index === current || undefined}
            className="compass-tab"
            onClick={() => {
              panel.current?.choose(index);
              setCurrent(index);
              setPaused(true);
            }}
          >
            {short}
          </button>
        ))}
      </div>
    </div>
  );
}
