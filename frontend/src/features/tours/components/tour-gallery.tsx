"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { Dialog } from "radix-ui";
import type { ImageAsset } from "@/assets/config";
import { Button, CloseIcon, Media } from "@/components/ui";
import { content } from "@/content";
import { cn } from "@/lib/cn";

const t = content.tourDetail;
const sizes = "(min-width: 64rem) 58vw, 100vw";

/**
 * The trip's photos as a fixed grid: the main photo large on the left, the next two stacked beside it, so
 * nothing on the page moves and every photo is in view at once. A wide banner of a main photo (a collage)
 * runs whole across the top instead, with the next two side by side under it. Any more photos follow in rows
 * of three small tiles. The small tiles crop to fill;
 * tapping any photo opens a full-screen view where every photo shows whole, at its own
 * shape, starting from the one tapped. One photo shows on its own at its own shape; without photos it shows
 * the site's blank photo slot.
 */
export function TourGallery({ name, images }: { name: string; images: ImageAsset[] }) {
  const [open, setOpen] = useState<number | null>(null);
  const total = images.length;

  const lead = images[0];
  if (!lead?.src) {
    // No photos yet: the blank slot, so the page keeps its shape.
    const blank = { src: null, alt: t.photoPlaceholder, label: t.photoPlaceholder, ratio: "video" as const };
    return <Media asset={blank} priority sizes={sizes} />;
  }
  if (total === 1) {
    return (
      <div className={tile}>
        <Image
          src={lead.src}
          alt={lead.alt}
          width={lead.width}
          height={lead.height}
          priority
          unoptimized={lead.original}
          sizes={sizes}
          className="block h-auto w-full"
        />
      </div>
    );
  }

  const banner = lead.ratio === "wide";
  const rest = images.slice(1, 3);
  const more = images.slice(3);

  return (
    <div className="flex flex-col gap-1 md:gap-2">
      <ul
        aria-label={t.galleryLabel}
        className={cn(
          "grid gap-1 md:gap-2",
          banner ? "grid-cols-2" : "aspect-video grid-cols-3 grid-rows-2",
        )}
      >
        <li className={banner ? "col-span-2" : "col-span-2 row-span-2"}>
          <button type="button" onClick={() => setOpen(0)} className={cn(tile, "group size-full")}>
            {banner ? (
              <Image
                src={lead.src}
                alt={lead.alt}
                width={lead.width}
                height={lead.height}
                priority
                unoptimized={lead.original}
                sizes={sizes}
                className="block h-auto w-full"
              />
            ) : (
              <Image
                src={lead.src}
                alt={lead.alt}
                fill
                priority
                unoptimized={lead.original}
                sizes={sizes}
                className={cn(zoom, "object-cover")}
                style={{ objectPosition: lead.focus }}
              />
            )}
          </button>
        </li>
        {rest.map((photo, i) => (
          <li
            key={photo.src}
            className={cn(banner ? (rest.length === 1 ? "col-span-2 aspect-wide" : "aspect-video") : rest.length === 1 && "row-span-2")}
          >
            <button type="button" onClick={() => setOpen(i + 1)} className={cn(tile, "group size-full")}>
              <Image
                src={photo.src!}
                alt={photo.alt}
                fill
                unoptimized={photo.original}
                sizes="(min-width: 64rem) 29vw, 50vw"
                className={cn(zoom, "object-cover")}
                style={{ objectPosition: photo.focus }}
              />
            </button>
          </li>
        ))}
      </ul>
      {more.length > 0 && (
        // Any photos past the first three, as rows of three small tiles, so every photo is in view.
        <ul aria-label={t.galleryLabel} className="grid grid-cols-3 gap-1 md:gap-2">
          {more.map((photo, i) => (
            <li key={photo.src} className="aspect-video">
              <button type="button" onClick={() => setOpen(i + 3)} className={cn(tile, "group size-full")}>
                <Image
                  src={photo.src!}
                  alt={photo.alt}
                  fill
                  unoptimized={photo.original}
                  sizes="(min-width: 64rem) 20vw, 33vw"
                  className={cn(zoom, "object-cover")}
                  style={{ objectPosition: photo.focus }}
                />
              </button>
            </li>
          ))}
        </ul>
      )}

      <PhotoViewer name={name} images={images} start={open} onClose={() => setOpen(null)} />
    </div>
  );
}

/** A photo's frame: the same radius, border and inner hairline as Media's. */
const tile =
  "relative block overflow-hidden rounded-lg border border-border bg-placeholder after:pointer-events-none after:absolute after:inset-0 after:rounded-[inherit] after:ring-1 after:ring-foreground/5 after:ring-inset";
const zoom = "transition-transform duration-(--duration-slow) ease-out-strong motion-safe:group-hover:scale-[1.03]";

/** Every photo whole, one under another, full screen; it opens scrolled to the photo that was tapped. */
function PhotoViewer({
  name,
  images,
  start,
  onClose,
}: {
  name: string;
  images: ImageAsset[];
  start: number | null;
  onClose: () => void;
}) {
  const listRef = useRef<HTMLUListElement>(null);

  useEffect(() => {
    if (start === null) return;
    // Wait a frame for the dialog to mount, then bring the tapped photo to the top.
    const frame = requestAnimationFrame(() => listRef.current?.children[start]?.scrollIntoView({ block: "start" }));
    return () => cancelAnimationFrame(frame);
  }, [start]);

  return (
    <Dialog.Root open={start !== null} onOpenChange={(next) => !next && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-(--z-overlay) bg-background data-[state=open]:animate-[overlay-in_var(--duration-modal)_var(--ease-out-strong)]">
          <Dialog.Content aria-describedby={undefined} className="flex h-full flex-col text-foreground">
            <div className="flex items-center justify-between gap-4 border-b border-border px-gutter py-2">
              <Dialog.Title className="text-lg font-semibold">{t.allPhotosTitle(name)}</Dialog.Title>
              <Dialog.Close asChild>
                <Button variant="ghost" size="icon" aria-label={content.ui.close}>
                  <CloseIcon />
                </Button>
              </Dialog.Close>
            </div>
            <ul
              ref={listRef}
              className="mx-auto flex w-full max-w-4xl flex-1 scroll-pt-4 flex-col gap-4 overflow-y-auto px-gutter py-4 md:gap-6"
            >
              {images.map((photo) => (
                <li key={photo.src}>
                  <Image
                    src={photo.src!}
                    alt={photo.alt}
                    width={photo.width}
                    height={photo.height}
                    unoptimized={photo.original}
                    sizes="(min-width: 56rem) 56rem, 100vw"
                    className="h-auto w-full rounded-lg"
                  />
                </li>
              ))}
            </ul>
          </Dialog.Content>
        </Dialog.Overlay>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
