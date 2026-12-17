"use client";

import { useState, type SVGProps } from "react";
import Image from "next/image";
import { cn } from "@/lib/cn";

const PlayIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg viewBox="0 0 24 24" fill="currentColor" {...p}>
    <path d="M8 5.14v13.72a1 1 0 0 0 1.52.85l11.05-6.86a1 1 0 0 0 0-1.7L9.52 4.29A1 1 0 0 0 8 5.14Z" />
  </svg>
);
const VolumeIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...p}>
    <path d="M11 5 6 9H2v6h4l5 4V5Z" fill="currentColor" />
    <path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14" />
  </svg>
);
const CaptionsIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...p}>
    <rect x="3" y="5" width="18" height="14" rx="2" />
    <path d="M10 10.5a2 2 0 1 0 0 3M16 10.5a2 2 0 1 0 0 3" />
  </svg>
);
const SettingsIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...p}>
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" />
  </svg>
);
const FullscreenIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...p}>
    <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
  </svg>
);

export interface VideoPlayerProps {
  /** The still shown until the video is played. */
  poster: { src: string; alt: string };
  /** Running time, e.g. "4:12". */
  duration: string;
  /** The play button's accessible name, e.g. "Play the video: …". */
  playLabel: string;
  /** The video host's player (Bunny Stream), loaded only once play is pressed. Null = no video yet. */
  embedUrl?: string | null;
  /** The player frame's accessible name. */
  title?: string;
  /** A small label in the corner (the draft's "Video coming soon"). */
  note?: string;
  priority?: boolean;
  sizes?: string;
  className?: string;
}

/**
 * A video in a 16:9 frame, as a "facade": the page loads only the poster, with a play button and a player's
 * controls drawn over it. Pressing play swaps in the video host's player (Bunny Stream's, started straight
 * away), so no video loads until someone wants to watch, and none ever comes from Supabase. Without an
 * `embedUrl` (a sample vlog) it stays a still.
 *
 * The frame is dark in both themes (like any video player); only its outline follows the theme.
 */
export function VideoPlayer({
  poster,
  duration,
  playLabel,
  embedUrl,
  title,
  note,
  priority,
  sizes = "100vw",
  className,
}: VideoPlayerProps) {
  const [playing, setPlaying] = useState(false);
  const frame = cn("relative aspect-video w-full overflow-hidden rounded-lg border border-border bg-player", className);

  if (playing && embedUrl) {
    return (
      <div className={frame}>
        <iframe
          src={embedUrl}
          title={title ?? playLabel}
          className="absolute inset-0 size-full border-0"
          allow="accelerometer; gyroscope; autoplay; encrypted-media; picture-in-picture; fullscreen"
          allowFullScreen
        />
      </div>
    );
  }

  return (
    <div className={frame}>
      {poster.src && (
        <Image
          src={poster.src}
          alt={poster.alt}
          fill
          priority={priority}
          sizes={sizes}
          className="object-cover"
          // Bunny's thumbnails come from Bunny's CDN as they are: no copy is made of them here.
          unoptimized={poster.src.startsWith("http")}
        />
      )}

      {/* A dark fade under the controls, so the white controls read on any picture. */}
      <div aria-hidden="true" className="absolute inset-x-0 bottom-0 h-2/5 bg-linear-to-t from-player-scrim to-transparent" />

      {note && (
        <span className="absolute top-3 left-3 rounded-full bg-player-scrim px-3 py-1 text-xs font-semibold text-player-ink md:top-4 md:left-4">
          {note}
        </span>
      )}

      <button
        type="button"
        aria-label={playLabel}
        onClick={() => setPlaying(true)}
        className="absolute top-1/2 left-1/2 grid size-16 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border-2 border-player-ink bg-primary text-primary-foreground shadow-lg transition-[scale,background-color] duration-(--duration-fast) ease-out hover:scale-105 hover:bg-primary-hover md:size-20"
      >
        <PlayIcon className="ml-1 size-7 md:size-9" aria-hidden="true" />
      </button>

      {/* The controls are drawn, not working, until the real player is in: hidden from screen readers. */}
      <div aria-hidden="true" className="absolute inset-x-0 bottom-0 flex flex-col gap-2 px-3 pb-2 text-player-ink md:gap-3 md:px-5 md:pb-4">
        <div className="relative h-1 rounded-full bg-player-track">
          <div className="absolute inset-y-0 left-0 w-1/6 rounded-full bg-player-buffered" />
          <div className="absolute top-1/2 left-0 size-3 -translate-y-1/2 rounded-full bg-primary ring-2 ring-player-ink" />
        </div>
        <div className="flex items-center gap-3 md:gap-5">
          <PlayIcon className="size-5" />
          <VolumeIcon className="size-5" />
          <span className="text-xs font-medium tabular-nums md:text-sm">{duration ? `0:00 / ${duration}` : "0:00"}</span>
          <span className="flex-1" />
          <CaptionsIcon className="hidden size-5 sm:block" />
          <SettingsIcon className="size-5" />
          <FullscreenIcon className="size-5" />
        </div>
      </div>
    </div>
  );
}
