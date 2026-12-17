"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { Dialog } from "radix-ui";
import { content } from "@/content";
import { cn } from "@/lib/cn";
import { Button } from "./button";
import { ChevronLeftIcon, ChevronRightIcon, CloseIcon, GridIcon, ZoomInIcon, ZoomOutIcon } from "./icons";

const t = content.ui.photoGallery;

export interface GalleryPhoto {
  src: string;
  alt: string;
}

export interface PhotoGalleryProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Shown at the top of the grid, such as "Group Tours & Guests". */
  title: string;
  photos: GalleryPhoto[];
}

const MIN_ZOOM = 1;
const MAX_ZOOM = 4;
/** How far one click or tap zooms in. */
const TAP_ZOOM = 2.5;
/** How far the pointer may move and still count as a tap, not a drag. */
const TAP_SLOP = 6;
/** How far a swipe must go (unzoomed) to move to the next or previous photo. */
const SWIPE_DISTANCE = 50;

/**
 * A phone-style photo gallery over the page. The page darkens behind it and the gallery opens as a grid of
 * square thumbnails, like a phone's photo app (full screen on phones, a tall card on wider screens). Tapping a
 * thumbnail opens that photo full screen on a dark backdrop with:
 *
 * - previous and next buttons (also the arrow keys, Home and End, and swiping on touch screens);
 * - a "3 / 15" counter whose number can be typed in to jump straight to a photo;
 * - a strip of thumbnails at the bottom to jump to any photo;
 * - zoom: click or tap the photo to zoom in where you pointed (again to zoom out), scroll the mouse wheel or
 *   pinch, the + and − buttons or keys, then drag to look around. 0 resets.
 *
 * Escape (or the grid button) goes from a photo back to the grid; Escape on the grid closes the gallery.
 */
export function PhotoGallery({ open, onOpenChange, title, photos }: PhotoGalleryProps) {
  const [viewing, setViewing] = useState<number | null>(null);
  const tileRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const total = photos.length;

  const close = (next: boolean) => {
    if (!next) setViewing(null);
    onOpenChange(next);
  };

  const backToGrid = () => {
    const last = viewing;
    setViewing(null);
    // Put focus back on the thumbnail of the photo that was showing.
    if (last !== null) requestAnimationFrame(() => tileRefs.current[last]?.focus());
  };

  return (
    <Dialog.Root open={open} onOpenChange={close}>
      <Dialog.Portal>
        <Dialog.Overlay
          className={cn(
            "fixed inset-0 z-(--z-overlay) bg-overlay backdrop-blur-sm",
            "data-[state=open]:animate-[overlay-in_var(--duration-modal)_var(--ease-out-strong)]",
            "data-[state=closed]:animate-[overlay-out_var(--duration-fast)_var(--ease-out-strong)]",
          )}
        />
        <Dialog.Content
          aria-describedby={undefined}
          onEscapeKeyDown={(event) => {
            if (viewing === null) return;
            event.preventDefault();
            backToGrid();
          }}
          // The content fills the screen so the viewer can too; a click on the dark space around the card closes.
          onClick={(event) => event.target === event.currentTarget && close(false)}
          className="fixed inset-0 z-(--z-overlay) flex items-center justify-center md:p-gutter"
        >
          <div
            data-surface="card"
            className={cn(
              "flex h-dvh w-full flex-col overflow-hidden bg-background text-foreground shadow-lg",
              "md:h-[88dvh] md:max-w-3xl md:rounded-2xl md:border md:border-border-strong",
              "animate-[content-in_var(--duration-modal)_var(--ease-out-strong)]",
            )}
          >
            <div className="flex items-start justify-between gap-4 px-4 pt-4 pb-3 md:px-6 md:pt-5">
              <div className="min-w-0">
                <Dialog.Title className="text-2xl font-bold tracking-tight">{title}</Dialog.Title>
                <p className="text-sm text-muted-foreground">{t.count(total)}</p>
              </div>
              <Dialog.Close asChild>
                <Button variant="ghost" size="icon" aria-label={content.ui.close} className="rounded-full">
                  <CloseIcon className="size-5" />
                </Button>
              </Dialog.Close>
            </div>
            <ul
              aria-label={t.gridLabel(title)}
              className="grid flex-1 auto-rows-min grid-cols-3 gap-0.5 overflow-y-auto overscroll-contain md:grid-cols-4"
            >
              {photos.map((photo, i) => (
                <li key={`${photo.src}-${i}`} className="aspect-square">
                  <button
                    ref={(node) => {
                      tileRefs.current[i] = node;
                    }}
                    type="button"
                    aria-label={t.open(i + 1, total)}
                    onClick={() => setViewing(i)}
                    className="group relative block size-full cursor-zoom-in overflow-hidden bg-placeholder focus-visible:z-10 focus-visible:outline-offset-[-3px]"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={photo.src}
                      alt=""
                      loading="lazy"
                      decoding="async"
                      className="size-full object-cover object-top transition-transform duration-(--duration-slow) ease-out-strong motion-safe:group-hover:scale-[1.04]"
                    />
                  </button>
                </li>
              ))}
            </ul>
          </div>

          {viewing !== null && (
            <PhotoViewer
              title={title}
              photos={photos}
              index={viewing}
              onIndexChange={setViewing}
              onBack={backToGrid}
              onClose={() => close(false)}
            />
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

interface View {
  scale: number;
  x: number;
  y: number;
}
const RESET: View = { scale: 1, x: 0, y: 0 };

/** One photo full screen, with the controls described on PhotoGallery. */
function PhotoViewer({
  title,
  photos,
  index,
  onIndexChange,
  onBack,
  onClose,
}: {
  title: string;
  photos: GalleryPhoto[];
  index: number;
  onIndexChange: (index: number) => void;
  onBack: () => void;
  onClose: () => void;
}) {
  const total = photos.length;
  const photo = photos[index];
  const [view, setView] = useState<View>(RESET);
  const [dragging, setDragging] = useState(false);
  const [draft, setDraft] = useState(String(index + 1));
  const stageRef = useRef<HTMLDivElement>(null);
  const imageRef = useRef<HTMLImageElement>(null);
  const stripRef = useRef<HTMLOListElement>(null);
  // Each new photo starts unzoomed, with its number in the counter.
  const [shown, setShown] = useState(index);
  if (shown !== index) {
    setShown(index);
    setView(RESET);
    setDraft(String(index + 1));
  }

  // Its thumbnail scrolls into view.
  useEffect(() => {
    const thumb = stripRef.current?.children[index] as HTMLElement | undefined;
    const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    thumb?.scrollIntoView({ block: "nearest", inline: "center", behavior: smooth ? "smooth" : "auto" });
    // Load the neighbours ahead, so moving along is instant.
    for (const n of [index - 1, index + 1]) {
      const src = photos[n]?.src;
      if (src) new window.Image().src = src;
    }
  }, [index, photos]);

  // Focus the stage when the viewer opens, so the arrow keys work straight away.
  useEffect(() => {
    stageRef.current?.focus();
  }, []);

  const go = useCallback(
    (to: number) => onIndexChange(Math.min(total - 1, Math.max(0, to))),
    [onIndexChange, total],
  );

  /** Keeps a zoomed photo's edges from being dragged inside the screen (a side that fits stays centred). */
  const clamp = useCallback((next: View): View => {
    const stage = stageRef.current;
    const image = imageRef.current;
    const scale = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, next.scale));
    if (!stage || !image || scale === 1) return RESET;
    const maxX = Math.max(0, (image.offsetWidth * scale - stage.clientWidth) / 2);
    const maxY = Math.max(0, (image.offsetHeight * scale - stage.clientHeight) / 2);
    return {
      scale,
      x: Math.min(maxX, Math.max(-maxX, next.x)),
      y: Math.min(maxY, Math.max(-maxY, next.y)),
    };
  }, []);

  /**
   * Zooms to the scale `to` gives from the current one, keeping the point under (px, py) in place. The point is
   * measured from the stage's centre, which is where the photo scales from.
   */
  const zoomAt = useCallback(
    (to: (scale: number) => number, px = 0, py = 0) => {
      setView((current) => {
        const target = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, to(current.scale)));
        const k = target / current.scale;
        return clamp({ scale: target, x: px - (px - current.x) * k, y: py - (py - current.y) * k });
      });
    },
    [clamp],
  );

  /** A pointer's position measured from the stage's centre. */
  const fromCentre = (clientX: number, clientY: number) => {
    const rect = stageRef.current!.getBoundingClientRect();
    return { x: clientX - rect.left - rect.width / 2, y: clientY - rect.top - rect.height / 2 };
  };

  // The mouse wheel zooms. Added by hand because React's wheel listener cannot stop the page from scrolling.
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const p = fromCentre(event.clientX, event.clientY);
      zoomAt((scale) => scale * Math.exp(-event.deltaY * 0.002), p.x, p.y);
    };
    stage.addEventListener("wheel", onWheel, { passive: false });
    return () => stage.removeEventListener("wheel", onWheel);
  }, [zoomAt]);

  // Touch, pen and mouse: tap to zoom, drag to pan, pinch to zoom, swipe to move along.
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{
    startX: number;
    startY: number;
    moved: boolean;
    view: View;
    pinchDistance?: number;
  } | null>(null);

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if ((event.target as HTMLElement).closest("button")) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const points = [...pointers.current.values()];
    if (points.length === 1) {
      gesture.current = { startX: event.clientX, startY: event.clientY, moved: false, view };
    } else if (points.length === 2 && gesture.current) {
      gesture.current = {
        ...gesture.current,
        moved: true,
        view,
        pinchDistance: Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y),
      };
    }
    setDragging(true);
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!pointers.current.has(event.pointerId) || !gesture.current) return;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const g = gesture.current;
    const points = [...pointers.current.values()];
    if (points.length >= 2 && g.pinchDistance) {
      const distance = Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y);
      const mid = fromCentre((points[0].x + points[1].x) / 2, (points[0].y + points[1].y) / 2);
      zoomAt(() => g.view.scale * (distance / g.pinchDistance!), mid.x, mid.y);
      return;
    }
    const dx = event.clientX - g.startX;
    const dy = event.clientY - g.startY;
    if (Math.hypot(dx, dy) > TAP_SLOP) g.moved = true;
    if (g.view.scale > 1) setView(clamp({ ...g.view, x: g.view.x + dx, y: g.view.y + dy }));
  };

  const onPointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!pointers.current.has(event.pointerId)) return;
    pointers.current.delete(event.pointerId);
    const g = gesture.current;
    if (pointers.current.size > 0) {
      // One finger of a pinch lifted: carry on as a drag from where the other finger is.
      const [rest] = [...pointers.current.values()];
      if (g) gesture.current = { startX: rest.x, startY: rest.y, moved: true, view };
      return;
    }
    gesture.current = null;
    setDragging(false);
    if (!g || event.type === "pointercancel") return;
    const dx = event.clientX - g.startX;
    const dy = event.clientY - g.startY;
    if (!g.moved) {
      // A tap: zoom in where it landed, or back out.
      if (view.scale > 1) setView(RESET);
      else {
        const p = fromCentre(event.clientX, event.clientY);
        zoomAt(() => TAP_ZOOM, p.x, p.y);
      }
    } else if (g.view.scale === 1 && g.pinchDistance === undefined && Math.abs(dx) > SWIPE_DISTANCE && Math.abs(dx) > Math.abs(dy)) {
      go(index + (dx < 0 ? 1 : -1));
    }
  };

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.target instanceof HTMLInputElement) return;
    const actions: Record<string, () => void> = {
      ArrowLeft: () => go(index - 1),
      ArrowRight: () => go(index + 1),
      Home: () => go(0),
      End: () => go(total - 1),
      "+": () => zoomAt((scale) => scale * 1.5),
      "=": () => zoomAt((scale) => scale * 1.5),
      "-": () => zoomAt((scale) => scale / 1.5),
      "0": () => setView(RESET),
    };
    const action = actions[event.key];
    if (!action) return;
    event.preventDefault();
    action();
  };

  const jump = () => {
    const n = Number.parseInt(draft, 10);
    if (Number.isFinite(n)) go(n - 1);
    else setDraft(String(index + 1));
  };

  const zoomed = view.scale > 1;
  const control = "rounded-full text-player-ink hover:bg-player-track";
  const side =
    "absolute top-1/2 z-10 hidden -translate-y-1/2 rounded-full bg-player-scrim text-player-ink hover:bg-player-track disabled:pointer-events-none disabled:opacity-0 sm:inline-flex";

  return (
    <div
      role="group"
      aria-roledescription="carousel"
      aria-label={title}
      onKeyDown={onKeyDown}
      className="fixed inset-0 z-10 flex flex-col bg-player text-player-ink animate-[overlay-in_var(--duration-modal)_var(--ease-out-strong)]"
    >
      <div className="flex items-center gap-1 px-2 py-2 md:px-4">
        <Button variant="ghost" size="icon" aria-label={t.backToGrid} onClick={onBack} className={control}>
          <GridIcon className="size-5" />
        </Button>
        <p className="min-w-0 flex-1 truncate px-1 text-sm font-semibold">{title}</p>
        <Button
          variant="ghost"
          size="icon"
          aria-label={t.zoomOut}
          disabled={!zoomed}
          onClick={() => zoomAt((scale) => scale / 1.5)}
          className={control}
        >
          <ZoomOutIcon className="size-5" />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          aria-label={t.zoomIn}
          disabled={view.scale >= MAX_ZOOM}
          onClick={() => zoomAt((scale) => scale * 1.5)}
          className={control}
        >
          <ZoomInIcon className="size-5" />
        </Button>
        <Button variant="ghost" size="icon" aria-label={content.ui.close} onClick={onClose} className={control}>
          <CloseIcon className="size-5" />
        </Button>
      </div>

      <div
        ref={stageRef}
        tabIndex={0}
        role="img"
        aria-roledescription="slide"
        aria-label={`${t.position(index + 1, total)}: ${photo.alt}`}
        aria-describedby="photo-gallery-help"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        className={cn(
          "relative flex-1 touch-none overflow-hidden select-none focus-visible:outline-offset-[-3px]",
          zoomed ? (dragging ? "cursor-grabbing" : "cursor-grab") : "cursor-zoom-in",
        )}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          key={photo.src}
          ref={imageRef}
          src={photo.src}
          alt=""
          draggable={false}
          decoding="async"
          className={cn(
            "absolute inset-0 m-auto max-h-full max-w-full object-contain will-change-transform",
            !dragging && "transition-transform duration-(--duration-fast) ease-out",
          )}
          style={{ transform: `translate3d(${view.x}px, ${view.y}px, 0) scale(${view.scale})` }}
        />
        <p id="photo-gallery-help" className="sr-only">
          {t.help}
        </p>
        <Button
          variant="ghost"
          size="icon"
          aria-label={t.previous}
          disabled={index === 0}
          onClick={() => go(index - 1)}
          className={cn(side, "left-3 md:left-6")}
        >
          <ChevronLeftIcon className="size-6" />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          aria-label={t.next}
          disabled={index === total - 1}
          onClick={() => go(index + 1)}
          className={cn(side, "right-3 md:right-6")}
        >
          <ChevronRightIcon className="size-6" />
        </Button>
      </div>

      <div className="flex flex-col gap-2 px-2 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:px-4">
        <div className="flex items-center justify-center gap-2">
          <Button
            variant="ghost"
            size="icon"
            aria-label={t.previous}
            disabled={index === 0}
            onClick={() => go(index - 1)}
            className={cn(control, "disabled:opacity-30 sm:hidden")}
          >
            <ChevronLeftIcon className="size-5" />
          </Button>
          <form
            className="flex items-center gap-1.5 text-sm font-semibold tabular-nums"
            onSubmit={(event) => {
              event.preventDefault();
              jump();
            }}
          >
            <input
              type="number"
              inputMode="numeric"
              min={1}
              max={total}
              value={draft}
              aria-label={t.jumpTo}
              onChange={(event) => setDraft(event.target.value)}
              onBlur={jump}
              onFocus={(event) => event.target.select()}
              className="rounded-md border border-player-track bg-transparent px-1 py-0.5 text-center [appearance:textfield] focus-visible:border-player-ink [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
              style={{ width: `${Math.max(2, String(total).length) + 2}ch` }}
            />
            <span aria-hidden="true">{t.of(total)}</span>
          </form>
          <Button
            variant="ghost"
            size="icon"
            aria-label={t.next}
            disabled={index === total - 1}
            onClick={() => go(index + 1)}
            className={cn(control, "disabled:opacity-30 sm:hidden")}
          >
            <ChevronRightIcon className="size-5" />
          </Button>
          <p aria-live="polite" className="sr-only">
            {t.position(index + 1, total)}
          </p>
        </div>

        <ol
          ref={stripRef}
          aria-label={t.filmstrip}
          className="mx-auto flex max-w-full gap-1.5 overflow-x-auto overscroll-x-contain px-1 py-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {photos.map((thumb, i) => (
            <li key={`${thumb.src}-${i}`} className="shrink-0">
              <button
                type="button"
                aria-label={t.thumb(i + 1)}
                aria-current={i === index ? "true" : undefined}
                onClick={() => go(i)}
                className={cn(
                  "block size-12 overflow-hidden rounded-md opacity-50 ring-2 ring-transparent transition-[opacity,box-shadow] duration-(--duration-fast) hover:opacity-90 md:size-14",
                  i === index && "opacity-100 ring-player-ink",
                )}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={thumb.src} alt="" loading="lazy" decoding="async" className="size-full object-cover object-top" />
              </button>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}
