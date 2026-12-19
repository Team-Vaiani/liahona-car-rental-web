import { content } from "@/content";
import { CURRENCY_CODE } from "@/lib/currency";
import { SITE_URL } from "@/lib/site";
import { phoneNumbers } from "@/lib/site-content";
import type { Vehicle } from "@/types";

/**
 * Structured data ("JSON-LD") tells search engines what a page is about, so results can show
 * rich details such as a price. Builders only; the <script> tag is in components/seo/json-ld.tsx.
 */

/**
 * The company itself. Placed on the home page. The phone, tagline and address are the ones set in the
 * Website editor, as plain text.
 */
export function businessSchema(company: { phone: string; description: string; address: string }) {
  return {
    "@context": "https://schema.org",
    "@type": "AutoRental",
    name: content.site.name,
    description: company.description,
    url: SITE_URL,
    // The square logo (Website editor → Branding), also the link preview picture (shareImage in lib/seo.ts).
    // Google may use it beside results.
    logo: `${SITE_URL}/brand/logo-square`,
    image: `${SITE_URL}/brand/logo-square`,
    // Each number on its own when there are several ("0907 … / 0961 …").
    telephone: phoneNumbers(company.phone),
    email: content.site.email,
    address: { "@type": "PostalAddress", streetAddress: company.address, addressCountry: "PH" },
  };
}

/** One rentable vehicle with its daily price. */
export function vehicleSchema(vehicle: Vehicle) {
  const image = vehicle.images.find((asset) => asset.src)?.src;
  return {
    "@context": "https://schema.org",
    "@type": ["Product", "Car"],
    name: vehicle.name,
    url: `${SITE_URL}/vehicles/${vehicle.slug}`,
    ...(image ? { image: image.startsWith("http") ? image : `${SITE_URL}${image}` } : {}),
    category: content.enums.vehicleCategory[vehicle.category],
    ...(vehicle.seats !== undefined ? { seatingCapacity: vehicle.seats } : {}),
    offers: {
      "@type": "Offer",
      priceCurrency: CURRENCY_CODE,
      price: vehicle.pricePerDay,
      // The price is per rental day.
      priceSpecification: { "@type": "UnitPriceSpecification", price: vehicle.pricePerDay, priceCurrency: CURRENCY_CODE, unitCode: "DAY" },
      availability: vehicle.status === "available" ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
    },
  };
}
