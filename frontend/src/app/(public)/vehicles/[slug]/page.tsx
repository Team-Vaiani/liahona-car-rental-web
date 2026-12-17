import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { getVehicleBySlug, listVehicles } from "@/api/vehicles";
import { RichText } from "@/components/sections/rich-text";
import { JsonLd } from "@/components/seo/json-ld";
import { Section, Skeleton } from "@/components/ui";
import { content } from "@/content";
import { VehicleDetail } from "@/features/vehicles/components/vehicle-detail";
import { formatCurrency } from "@/lib/currency";
import { VEHICLE_CATEGORIES } from "@/lib/constants";
import { buildMetadata } from "@/lib/seo";
import { vehicleSchema } from "@/lib/structured-data";
import { isBlankHtml } from "@/lib/vehicles";

type Props = { params: Promise<{ slug: string }> };

/** Pre-builds a page for every vehicle so they load instantly and can be indexed. */
export async function generateStaticParams() {
  const vehicles = await listVehicles();
  return vehicles.map((vehicle) => ({ slug: vehicle.slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const vehicle = await getVehicleBySlug(slug);
  if (!vehicle) return { title: content.vehicleDetail.metaFallbackTitle };

  return buildMetadata({
    title: vehicle.name,
    description: content.vehicleDetail.metaDescription(vehicle.name, formatCurrency(vehicle.pricePerDay)),
    path: `/vehicles/${vehicle.slug}`,
  });
}

export default async function VehiclePage({ params }: Props) {
  const { slug } = await params;
  const vehicle = await getVehicleBySlug(slug);
  if (!vehicle) {
    // The Vehicles page used to have one page per type (/vehicles/sedan). Now every car has its own page, so an
    // old type link opens the list of that type's cars instead of a dead end.
    if ((VEHICLE_CATEGORIES as readonly string[]).includes(slug)) redirect(`/vehicles?category=${slug}`);
    notFound();
  }

  return (
    <>
      <JsonLd data={vehicleSchema(vehicle)} />
      <Suspense
        fallback={
          <Section>
            <Skeleton className="aspect-photo h-auto" />
          </Section>
        }
      >
        <VehicleDetail
          slug={slug}
          initialVehicle={vehicle}
          description={vehicle.description && !isBlankHtml(vehicle.description) ? <RichText html={vehicle.description} className="max-w-prose" /> : null}
        />
      </Suspense>
    </>
  );
}
