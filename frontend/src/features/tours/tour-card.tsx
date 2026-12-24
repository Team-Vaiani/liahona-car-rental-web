import Link from "next/link";
import { pictureUrl } from "@/api/site-content";
import { Button, ButtonArrow, Card, CompassStar, Media, Price } from "@/components/ui";
import { content } from "@/content";
import { cn } from "@/lib/cn";
import { PhotoFlow } from "./photo-flow";
import type { Tour, TourPhoto as Photo } from "@/types";

const t = content.tours;

/** Opens the contact form with a request for this tour already started. */
const askHref = (tour: Tour) => `/contact?tour=${encodeURIComponent(tour.slug)}`;

/** A tour photo, or the brand's navy with the compass star until there is one. */
function TourPhoto({ photo, name, sizes, className }: { photo: Photo | null; name: string; sizes: string; className?: string }) {
  const src = photo && pictureUrl(photo.file);
  if (src) {
    const asset = { src, alt: photo.alt || name, label: name, ratio: "photo" as const };
    return (
      <div className="relative overflow-hidden rounded-[inherit]">
        <Media asset={asset} sizes={sizes} zoom className={className} />
        <span aria-hidden="true" className="photo-sheen pointer-events-none" />
      </div>
    );
  }
  return (
    <div aria-hidden="true" className={cn("hero-brand relative isolate grid aspect-photo place-items-center overflow-hidden", className)}>
      <CompassStar className="w-1/4 max-w-20" lightClassName="fill-hero-gold" shadeClassName="fill-hero-ink/60" />
    </div>
  );
}

function TourPrice({ tour }: { tour: Tour }) {
  if (tour.price === null) return <p className="font-semibold text-price">{t.noPrice}</p>;
  return <Price amount={tour.price} unit={tour.priceUnit || undefined} />;
}

function AskButton({ tour, className }: { tour: Tour; className?: string }) {
  return (
    <Button asChild className={className}>
      <Link href={askHref(tour)} aria-label={t.askLabel(tour.name)}>
        {t.ask}
        <ButtonArrow />
      </Link>
    </Button>
  );
}

/**
 * One tour. A tour that visits several places takes the full width and shows each place with its photo; a
 * single destination is a card with one large photo.
 */
export function TourCard({ tour }: { tour: Tour }) {
  if (tour.stops.length > 0) {
    return (
      <Card as="article" className="gap-6 p-4 sm:p-6 md:p-8">
        <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between md:gap-8">
          <div className="flex flex-col gap-2">
            <p className="eyebrow text-price">{t.stops(tour.stops.length)}</p>
            <h3 className="text-3xl md:text-4xl">{tour.name}</h3>
            {tour.description && <p className="max-w-prose text-lg text-muted">{tour.description}</p>}
          </div>
          <div className="flex shrink-0 flex-col gap-3 md:items-end">
            <TourPrice tour={tour} />
            <AskButton tour={tour} />
          </div>
        </div>
        {/* Phones: the places move past one at a time. Wider screens show them all. */}
        <PhotoFlow
          label={t.stopsLabel(tour.name)}
          photos={tour.stops.map((stop) => ({ title: stop.name, src: stop.photo && pictureUrl(stop.photo.file), alt: stop.photo?.alt || stop.name }))}
          sizes="70vw"
          className="sm:hidden"
        />
        <ul aria-label={t.stopsLabel(tour.name)} className="grid grid-cols-3 gap-x-4 gap-y-5 max-sm:hidden lg:grid-cols-5">
          {tour.stops.map((stop, index) => (
            <li key={`${stop.name}-${index}`} className="group flex flex-col gap-2">
              <TourPhoto photo={stop.photo} name={stop.name} sizes="(min-width: 64rem) 18vw, 30vw" className="aspect-photo rounded-md" />
              <span className="font-semibold leading-snug">{stop.name}</span>
            </li>
          ))}
        </ul>
      </Card>
    );
  }

  return (
    <Card as="article" className="group h-full overflow-hidden">
      <TourPhoto photo={tour.photo} name={tour.name} sizes="(min-width: 64rem) 33vw, 100vw" className="aspect-photo rounded-none border-0 border-b" />
      <div className="flex flex-1 flex-col gap-4 p-5 md:p-6">
        <div className="flex flex-col gap-2">
          <h3 className="text-2xl">{tour.name}</h3>
          {tour.description && <p className="text-muted">{tour.description}</p>}
        </div>
        <div className="mt-auto flex flex-col gap-3 border-t border-border pt-4">
          <TourPrice tour={tour} />
          <AskButton tour={tour} className="w-full" />
        </div>
      </div>
    </Card>
  );
}
