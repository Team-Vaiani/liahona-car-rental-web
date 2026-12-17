import Link from "next/link";
import { images } from "@/assets/config";
import { Badge, Button, Card, MediaCarousel, Price } from "@/components/ui";
import { content } from "@/content";
import { cn } from "@/lib/cn";
import { formatCurrency } from "@/lib/currency";
import { calcRentalTotal, type RentalSearch } from "@/lib/rental";
import type { Vehicle } from "@/types";
import { bookHref, vehicleHref } from "../links";
import { VehicleTagList } from "./vehicle-tags";

export type VehicleCardLayout = "tile" | "feature" | "row";

interface VehicleCardProps {
  vehicle: Vehicle;
  /** Chosen dates, if the visitor searched. Shows the total for the trip. */
  rental?: RentalSearch | null;
  days?: number | null;
  /**
   * "tile": the catalog card. "feature": the large lead card on the home page.
   * "row": a compact horizontal entry, listed beside a feature card.
   */
  layout?: VehicleCardLayout;
  /**
   * Catalog tiles only: the tile sits two to a row on phones, so below `sm` it tightens its padding, type and
   * footer to fit. From `sm` up it is the usual tile.
   */
  compact?: boolean;
}

/**
 * One car (every car in the fleet has its own entry and page). The whole card links to the detail page (the name's link stretches over it);
 * "Book now" is the one separate action, a shortcut straight into the booking.
 */
export function VehicleCard({
  vehicle,
  rental = null,
  days = null,
  layout = "tile",
  compact = false,
}: VehicleCardProps) {
  const t = content.vehicleCard;
  const available = vehicle.status === "available";
  const href = vehicleHref(vehicle.slug, rental);
  const isRow = layout === "row";
  const narrow = layout === "tile" && compact;

  return (
    <Card
      as="article"
      className={cn(
        // Hover: the card lifts a step and its picture eases in. Both stay small: it is a list people scan.
        "group relative h-full overflow-hidden transition-[border-color,box-shadow,transform] duration-(--duration-modal) ease-out-strong hover:border-border-strong hover:shadow-lg focus-within:border-border-strong motion-safe:hover:-translate-y-0.5",
        // The home page's picks stand out from the page at rest: a 2px brand-blue outline and a deep shadow
        // (the lead card deepest). Hover or focus lifts the card higher.
        layout !== "tile" && "border-2 border-primary hover:border-primary focus-within:border-primary",
        layout === "feature" && "shadow-showcase-lead hover:shadow-showcase-lift motion-safe:hover:-translate-y-1",
        isRow && "shadow-showcase hover:shadow-showcase-lead lg:flex-row",
      )}
    >
      {/*
        The cutouts are transparent and sit on the shared vehicle stage. Row cards stretch taller than their
        photo, so they show the whole photo on that stage rather than cropping the vehicle.
        Below desktop the row cards stack and match the lead card, and the home page cards crop in on the
        cutout's empty margin so the vehicle reads big. Every cutout's vehicle (with its shadow) is centred in
        the 1600×1200 photo and sits within x 230–1370, y 230–970 (scripts/normalize-vehicle-photos.mjs):
        a 3:2 frame zoomed 1.33× from the centre shows x 200–1400, y 200–1000, so no roof or wheel is clipped.
        The crop uses `transform`, so it adds to the hover zoom (`scale`) rather than replacing it.
        The card shows only the first photo (the card photo); any photos after it are for the vehicle's own page
        (VehicleGallery), where visitors swipe through them.
      */}
      <div className={cn(layout === "tile" && "p-2 pb-0", isRow && "lg:shrink-0")}>
        <MediaCarousel
          zoom
          assets={[vehicle.images[0] ?? images.vehicle]}
          hostSelector="article"
          sizes={
            layout === "feature"
              ? "(min-width: 64rem) 55vw, 100vw"
              : isRow
                ? "(min-width: 64rem) 10rem, 100vw"
                : `(min-width: 64rem) 33vw, (min-width: 40rem) 50vw, ${narrow ? "50vw" : "100vw"}`
          }
          className={cn(
            "vehicle-stage aspect-video",
            // Catalog tiles: the photo is inset in the card, on its own rounded stage. The home picks run edge to edge.
            layout === "tile" ? "rounded-md border-0" : "rounded-none border-0 border-b",
            layout !== "tile" && "max-lg:aspect-[3/2] max-lg:[&_img]:origin-center max-lg:[&_img]:[transform:scale(1.333)]",
            isRow && "lg:aspect-photo lg:w-40 lg:shrink-0 lg:border-r lg:border-b-0 lg:[&_img]:object-contain",
          )}
        />
      </div>

      <div
        className={cn(
          "flex flex-1 flex-col gap-4 p-4",
          layout !== "tile" && "md:gap-6 md:p-6",
          isRow && "lg:gap-2 lg:p-4 lg:py-3",
          narrow && "max-sm:gap-3 max-sm:p-3",
        )}
      >
        <div className="flex flex-col gap-1">
          {layout === "tile" && (
            <p className={cn("eyebrow text-[0.6875rem] text-price", narrow && "max-sm:text-[0.625rem]")}>{t.type(vehicle.category)}</p>
          )}
          <h3
            className={cn(
              layout === "tile" ? "text-lg" : "text-xl md:text-2xl",
              isRow && "lg:text-lg",
              narrow && "max-sm:text-base max-sm:leading-snug",
            )}
          >
            <Link
              href={href}
              className="text-inherit no-underline underline-offset-4 after:absolute after:inset-0 group-hover:underline"
            >
              {vehicle.name}
            </Link>
          </h3>
          <p className={cn("text-sm text-muted", narrow && "max-sm:text-xs")}>
            {layout !== "tile" && t.type(vehicle.category)}
            {vehicle.seats !== undefined && (
              <>
                {layout !== "tile" && " · "}
                <span className="whitespace-nowrap">{t.seats(vehicle.seats)}</span>
              </>
            )}
          </p>
          <VehicleTagList
            tags={vehicle.tags}
            label={t.tagsLabel(vehicle.name)}
            size={narrow || isRow ? "xs" : "sm"}
            className={cn("mt-1", isRow && "lg:mt-0")}
          />
        </div>

        <div
          className={cn(
            "mt-auto flex flex-wrap items-end justify-between gap-2",
            layout === "tile" && "border-t border-border pt-4",
            narrow && "max-sm:flex-col max-sm:items-stretch",
          )}
        >
          <div className="flex flex-col gap-1">
            <Price
              amount={vehicle.pricePerDay}
              unit={t.perDay}
              size={layout === "feature" ? "xl" : isRow ? "row" : narrow ? "tile" : "md"}
            />
            {days && (
              <p className={cn("text-sm text-muted", narrow && "max-sm:text-xs")}>
                {t.totalFor(days)}: {formatCurrency(calcRentalTotal(vehicle.pricePerDay, days))}
              </p>
            )}
            {!available && (
              <p>
                <Badge variant="warning">{t.unavailable}</Badge>
              </p>
            )}
          </div>

          {available ? (
            <Button asChild size="sm" className={cn("relative z-10", narrow && "max-sm:w-full")}>
              <Link href={bookHref(vehicle.slug, rental)}>{t.bookNow}</Link>
            </Button>
          ) : (
            <Button size="sm" disabled className={cn("relative z-10", narrow && "max-sm:w-full")}>
              {t.bookNow}
            </Button>
          )}
        </div>
      </div>
    </Card>
  );
}
