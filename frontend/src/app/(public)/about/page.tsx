import type { Metadata } from "next";
import { pictureUrl } from "@/api/site-content";
import { getSiteContent } from "@/api/site-content-cache";
import { CtaBanner } from "@/components/sections/cta-banner";
import { RichText } from "@/components/sections/rich-text";
import { Band, Media, PageHeader, Reveal, Section } from "@/components/ui";
import { content } from "@/content";
import { cn } from "@/lib/cn";
import { buildMetadata } from "@/lib/seo";

const t = content.about;

export const metadata: Metadata = buildMetadata({ ...t.meta, path: "/about" });

/**
 * The display title heads the story, the heart of the page: its opening line set large beside the rest.
 * The team follows straight after, so the founders the story names appear next; the values sit apart in the
 * page's one tinted band, and the page closes on the usual ask. The story, team and values are set in the
 * Website editor.
 */
export default async function AboutPage() {
  const { about } = await getSiteContent();

  return (
    <>
      {/* The story's opening line is its heading, held beside the paragraphs on wide screens while they scroll past. */}
      <Section>
        <div className="flex flex-col gap-10 lg:gap-16">
          <PageHeader display eyebrow={t.eyebrow} title={t.title} />
          <section aria-labelledby="story-heading" className="grid gap-8 lg:grid-cols-12 lg:gap-12">
            <h2
              id="story-heading"
              className="text-balance font-heading text-3xl leading-tight font-bold tracking-tight md:text-4xl lg:sticky lg:top-28 lg:col-span-5 lg:self-start"
            >
              <span className="sr-only">{t.story.title}: </span>
              {about.lead}
            </h2>
            <RichText html={about.story} className="max-w-prose gap-6 text-lg text-muted lg:col-span-7" />
          </section>
        </div>
      </Section>

      {/* Shown once the team is added (Website editor → About). */}
      {about.team.length > 0 && (
        <Section aria-labelledby="team-heading">
          <div className="flex flex-col gap-8 md:gap-10">
            <h2 id="team-heading">{about.teamTitle}</h2>
            {/* Phones: compact rows (photo beside the name). From sm: three photos that settle in turn. */}
            <Reveal
              as="ul"
              className={cn(
                "grid gap-y-6 sm:gap-x-6 lg:gap-x-10",
                about.team.length % 4 === 0 ? "sm:grid-cols-2 lg:grid-cols-4" : "sm:grid-cols-3",
              )}
            >
              {about.team.map((member, index) => (
                <li
                  key={index}
                  data-reveal-item=""
                  className="flex items-center gap-4 sm:flex-col sm:items-stretch sm:gap-4"
                >
                  {member.photo ? (
                    <Media
                      asset={{ src: pictureUrl(member.photo), alt: `${member.name}, ${member.role}`, label: member.name, ratio: "square" }}
                      sizes="(min-width: 64rem) 25vw, (min-width: 40rem) 33vw, 6rem"
                      className="w-24 shrink-0 sm:w-auto"
                      // Uploads come from Supabase Storage, already scaled down.
                      unoptimized={member.photo.kind === "upload"}
                    />
                  ) : (
                    // No photo yet: the first letter of the name in gold on the logo's navy, instead of an empty frame.
                    <div
                      aria-hidden="true"
                      className="ink flex aspect-square w-24 shrink-0 items-center justify-center rounded-lg sm:w-auto"
                    >
                      <span className="font-heading text-4xl font-semibold text-hero-gold sm:text-6xl">
                        {member.name.trim().charAt(0).toUpperCase()}
                      </span>
                    </div>
                  )}
                  <div className="flex flex-col gap-0.5 sm:border-t sm:border-border sm:pt-4">
                    <p className="font-heading text-lg font-bold tracking-tight md:text-xl">{member.name}</p>
                    <p className="text-sm text-muted">{member.role}</p>
                  </div>
                </li>
              ))}
            </Reveal>
          </div>
        </Section>
      )}

      <Band>
        <Section aria-labelledby="values-heading">
          <div className="flex flex-col gap-8 md:gap-10">
            <h2 id="values-heading">{about.valuesTitle}</h2>
            <ul className="ledger grid md:grid-cols-3 md:gap-x-10">
              {about.values.map((item, index) => (
                <li key={index} className="flex flex-col gap-2 py-6 md:pb-0">
                  <h3 className="text-xl font-extrabold tracking-display md:text-2xl">{item.title}</h3>
                  <RichText html={item.body} className="gap-2 text-muted" />
                </li>
              ))}
            </ul>
          </div>
        </Section>
      </Band>

      <CtaBanner
        title={t.cta.title}
        buttonLabel={t.cta.button}
        href="/contact"
        afterBand
      />
    </>
  );
}
