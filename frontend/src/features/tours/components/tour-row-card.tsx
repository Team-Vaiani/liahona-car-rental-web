import Image from "next/image";
import Link from "next/link";
import type { ImageAsset } from "@/assets/config";
import { ArrowRightIcon, Price } from "@/components/ui";

export interface TourRowCardProps {
  name: string;
  price: number;
  href: string;
  /** The trip's first photo, shown in the card's left panel (a plain panel when there is none). */
  photo?: ImageAsset;
  /** The `sizes` for the photo, from how wide the card's column gets. */
  sizes?: string;
}

/**
 * A transfer or tour in a list, linking to its own page: a photo of where it goes on the left, the name and
 * price on the right. The photo has its own panel instead of sitting under the text, so the picture shows
 * whole and the name and price read cleanly in both themes. The price keeps one right-hand column across a
 * list so the prices can be compared at a glance.
 *
 * Hover: the card lifts, the photo eases in a little and the arrow moves forward. Keyboard focus gets the
 * site's focus ring on the whole card.
 */
export function TourRowCard({ name, price, href, photo, sizes = "11rem" }: TourRowCardProps) {
  return (
    <Link
      href={href}
      className="group @container flex min-h-24 items-stretch overflow-hidden rounded-xl border border-border bg-surface text-inherit no-underline shadow-sm transition-[box-shadow,border-color,translate] duration-(--duration-base) ease-out-strong hover:-translate-y-0.5 hover:border-border-strong hover:shadow-md"
    >
      <span className="relative w-24 shrink-0 overflow-hidden bg-surface-muted @sm:w-36 @lg:w-44">
        {photo?.src && (
          <Image
            src={photo.src}
            alt=""
            fill
            sizes={sizes}
            unoptimized={photo.original}
            className="object-cover transition-transform duration-(--duration-slow) ease-out-strong group-hover:scale-105"
            style={{ objectPosition: photo.focus }}
          />
        )}
      </span>
      <span className="flex min-w-0 flex-1 items-center gap-3 px-4 py-3 @lg:gap-4 @lg:px-5">
        {/* Sized by the card, not the screen (the cards sit in one, two or three columns): a narrow card puts the
            price under the name so a long name keeps its width; a wide one gives the price its own column. */}
        <span className="flex min-w-0 flex-1 flex-col gap-1 @lg:flex-row @lg:items-center @lg:gap-4">
          <span className="min-w-0 flex-1 text-base leading-snug font-semibold text-balance @lg:text-lg">{name}</span>
          <Price amount={price} className="shrink-0 gap-x-0 @lg:text-right" />
        </span>
        <ArrowRightIcon
          aria-hidden="true"
          className="size-4 shrink-0 text-muted transition-[translate,color] duration-(--duration-base) ease-out-strong group-hover:translate-x-0.5 group-hover:text-primary"
        />
      </span>
    </Link>
  );
}
