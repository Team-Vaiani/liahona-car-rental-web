import { content } from "@/content";
import { cn } from "@/lib/cn";

/**
 * THE ANIMATION SLOT: the Liahona logo (stacked, as on the business's own artwork) with a gold line that runs
 * underneath it like a road being drawn. Navy marks on the light page (public/images/brand/logo-stacked.png) and
 * cream ones in dark mode (logo-stacked-dark.png). The line's movement is CSS (.splash-road in globals.css) and
 * stops for prefers-reduced-motion. Both images are decorative (alt=""): the status's label names the screen.
 *
 * `big` sizes it up for the full-screen refresh splash, where it's the only thing on screen.
 */
function LoadingAnimation({ big = false }: { big?: boolean }) {
  const size = big ? "w-40 sm:w-48" : "w-32 sm:w-36";
  return (
    <div className={cn("flex flex-col items-center gap-6", size)}>
      {/* eslint-disable-next-line @next/next/no-img-element -- shown before hydration, so a plain img with a fixed size */}
      <img src="/images/brand/logo-stacked.png" alt="" width={816} height={1120} className="w-full dark:hidden" />
      {/* eslint-disable-next-line @next/next/no-img-element -- the dark mode twin of the image above */}
      <img src="/images/brand/logo-stacked-dark.png" alt="" width={816} height={1120} className="hidden w-full dark:block" />
      <span aria-hidden className="splash-road" />
    </div>
  );
}

export interface LoadingScreenProps {
  /** Cover the whole window (the screen shown on every refresh) instead of sitting inside the page. */
  fullscreen?: boolean;
  /** Fade the screen out. It stops catching clicks at once; the caller removes it once the fade is over. */
  leaving?: boolean;
  className?: string;
}

/** Loading screen for the public site: the animation slot plus the "Powered by" credit. */
export function LoadingScreen({ fullscreen = false, leaving = false, className }: LoadingScreenProps) {
  return (
    <div
      role="status"
      aria-label={content.loadingScreen.label}
      data-splash={fullscreen ? "" : undefined}
      className={cn(
        "flex flex-col items-center justify-center gap-4 px-gutter py-section text-center",
        fullscreen ? "fixed inset-0 z-(--z-splash) bg-background" : "min-h-[60vh]",
        "transition-opacity duration-(--duration-modal) ease-out-strong",
        leaving && "pointer-events-none opacity-0",
        className,
      )}
    >
      <LoadingAnimation big={fullscreen} />
      <p className="text-lg font-medium text-muted">{content.footer.credit}</p>
    </div>
  );
}
