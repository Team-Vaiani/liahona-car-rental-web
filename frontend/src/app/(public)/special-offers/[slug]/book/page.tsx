import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTourBySlug } from "@/api/tours";
import { ChevronLeftIcon, Section } from "@/components/ui";
import { content } from "@/content";
import { TripBookingForm } from "@/features/tours/components/trip-booking-form";
import { buildMetadata } from "@/lib/seo";

const t = content.tripBooking;

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const tour = await getTourBySlug(slug);
  if (!tour) return { title: content.tourDetail.metaFallbackTitle };
  return {
    ...buildMetadata({ title: t.metaTitle(tour.name), description: t.metaDescription(tour.name), path: `/special-offers/${slug}/book` }),
    robots: { index: false },
  };
}

/**
 * Booking a transfer, tour or the van with driver: one form (src/features/tours/components/trip-booking-form.tsx),
 * then the same pay page as a car. A trip without a price ("ask us") cannot be booked online.
 */
export default async function TripBookingPage({ params }: Props) {
  const { slug } = await params;
  const tour = await getTourBySlug(slug);
  if (!tour || tour.price <= 0) notFound();

  return (
    <Section className="pt-6 md:pt-8">
      <div className="flex flex-col gap-6 md:gap-8">
        <div className="flex flex-col gap-4">
          <Link
            href={`/special-offers/${tour.slug}`}
            className="inline-flex min-h-control-sm items-center gap-1 self-start text-sm font-semibold underline-offset-4 hover:underline"
          >
            <ChevronLeftIcon className="size-4" aria-hidden="true" />
            {t.back}
          </Link>
          <header className="flex flex-col gap-2">
            <p className="text-sm font-semibold text-muted">{content.tourDetail.kind[tour.kind]}</p>
            <h1>{t.title(tour.name)}</h1>
            <p className="max-w-prose text-lg text-muted">{t.description}</p>
          </header>
        </div>
        <TripBookingForm
          trip={{ slug: tour.slug, name: tour.name, kind: tour.kind, price: tour.price, capacity: tour.capacity }}
        />
      </div>
    </Section>
  );
}
