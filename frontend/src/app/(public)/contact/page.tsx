import type { Metadata } from "next";
import { pictureUrl } from "@/api/site-content";
import { getSiteContent } from "@/api/site-content-cache";
import { getTourName } from "@/api/tours";
import { getVehicleBySlug } from "@/api/vehicles";
import { RichText } from "@/components/sections/rich-text";
import { Card, Media, PageHeader, Section } from "@/components/ui";
import { content } from "@/content";
import { ContactForm } from "@/features/contact/contact-form";
import { PinMap } from "@/features/shared/pin-map";
import { buildMetadata } from "@/lib/seo";
import { contactPhone, phoneHref, phoneNumbers, type SiteContent } from "@/lib/site-content";

const t = content.contact;

export const metadata: Metadata = buildMetadata({ ...t.meta, path: "/contact" });

export default async function ContactPage({
  searchParams,
}: {
  searchParams: Promise<{ vehicle?: string; tour?: string }>;
}) {
  // "/contact?vehicle=toyota-vios" preselects that vehicle (used by "Ask About This Vehicle"), and
  // "/contact?tour=city-tour" starts the message with a request for that tour (used by the Tours page's cards);
  // "/contact?tour=1", or a tour no longer listed, starts it with a general tour request.
  const { vehicle: vehicleSlug, tour } = await searchParams;
  const [vehicle, site, tourName] = await Promise.all([
    vehicleSlug ? getVehicleBySlug(vehicleSlug) : null,
    getSiteContent(),
    tour ? getTourName(tour) : null,
  ]);
  const phone = contactPhone(site);

  return (
    <Section>
      <div className="grid gap-12 lg:grid-cols-12 lg:gap-12">
        {/* Phones: the photo drops below the form, so the form follows straight after the details. */}
        <div className="contents lg:col-span-5 lg:flex lg:flex-col lg:gap-8">
          <PageHeader display eyebrow={t.eyebrow} title={t.title} description={t.subtitle} />

          {/* One rhythm down the column: each detail opens on a rule, phone and hours large, address small. */}
          <section aria-labelledby="details-heading" className="flex flex-col">
            <h2 id="details-heading" className="sr-only">
              {t.details.title}
            </h2>
            {/* Phone and hours lead: most people call. The address follows, smaller. */}
            <dl className="ledger">
              <div className="flex flex-col gap-1 py-4">
                <dt className="text-sm text-muted">{t.details.phone}</dt>
                {phoneNumbers(phone).map((number) => (
                  <dd key={number}>
                    <a
                      href={phoneHref(number)}
                      className="font-heading text-3xl font-extrabold tracking-display text-foreground no-underline tabular-nums underline-offset-4 hover:underline md:text-4xl"
                    >
                      {number}
                    </a>
                  </dd>
                ))}
              </div>
              <div className="flex flex-col gap-1 py-4">
                <dt className="text-sm text-muted">{t.details.email}</dt>
                <dd>
                  <a
                    href={`mailto:${content.site.email}`}
                    className="font-heading text-xl font-bold tracking-tight break-all text-foreground no-underline underline-offset-4 hover:underline"
                  >
                    {content.site.email}
                  </a>
                </dd>
              </div>
              <div className="flex flex-col gap-1 py-4">
                <dt className="text-sm text-muted">{t.details.hours}</dt>
                <dd>
                  <RichText html={site.contact.hours} className="gap-1 font-heading text-xl font-bold tracking-tight" />
                </dd>
              </div>
            </dl>
            <dl className="border-t border-border pt-4">
              <div className="flex flex-col gap-1">
                <dt className="text-sm text-muted">{t.details.address}</dt>
                <dd>
                  <RichText html={site.contact.address} className="gap-1 font-medium" />
                </dd>
              </div>
            </dl>
          </section>
          <div className="order-last lg:order-none">
            <OfficeMedia contact={site.contact} />
          </div>
        </div>

        {/* The form is the one thing to do here, so it is raised off the page like the home booking bar. */}
        <Card
          as="section"
          variant="raised"
          aria-labelledby="form-heading"
          className="gap-6 p-5 sm:p-6 md:p-8 lg:col-span-7"
        >
          <h2 id="form-heading" className="text-2xl font-extrabold tracking-display">
            {t.form.title}
          </h2>
          <ContactForm
            defaultVehicleId={vehicle?.id}
            defaultMessage={tourName ? content.tours.contactMessageFor(tourName) : tour ? content.tours.contactMessage : undefined}
          />
        </Card>
      </div>
    </Section>
  );
}

/** Beside the details, as set in the Website editor: a map with the office's pin, a photo of it, or the empty frame. */
function OfficeMedia({ contact }: { contact: SiteContent["contact"] }) {
  if (contact.media === "map" && contact.map) {
    return (
      <PinMap
        label={t.details.mapLabel(contact.map.label)}
        point={contact.map}
        linkLabel={t.details.openMap(contact.map.label)}
        mapClassName="aspect-video"
      />
    );
  }
  const photo = contact.media === "photo" ? pictureUrl(contact.photo) : null;
  if (photo) {
    return (
      <Media
        asset={{ src: photo, alt: contact.photoAlt, label: contact.photoAlt, ratio: "video" }}
        sizes="(min-width: 64rem) 40vw, 100vw"
        unoptimized={contact.photo?.kind === "upload"}
      />
    );
  }
  return <Media asset="contact" sizes="(min-width: 64rem) 40vw, 100vw" />;
}
