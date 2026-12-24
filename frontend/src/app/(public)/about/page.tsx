import type { Metadata } from "next";
import { pictureUrl } from "@/api/site-content";
import { getSiteContent } from "@/api/site-content-cache";
import { CtaBanner } from "@/components/sections/cta-banner";
import { RichText } from "@/components/sections/rich-text";
import { Band, CompassStar, Media, PageHeader, Reveal, Section } from "@/components/ui";
import { content } from "@/content";
import { cn } from "@/lib/cn";
import { buildMetadata } from "@/lib/seo";
import { groupTeam } from "@/lib/site-content";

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
  const teamCards = groupTeam(about.team);
  /** Someone shares a photo, so every card takes the wider shape that fits two people. */
  const shared = teamCards.some((card) => card.members.length > 1);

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
            {/* People who share a photo share a card, wide enough for both; otherwise phones get compact rows. */}
            <Reveal
              as="ul"
              className={cn(
                "grid gap-y-8 sm:gap-x-6 lg:gap-x-10",
                shared || teamCards.length % 4 === 0 ? "sm:grid-cols-2" : "sm:grid-cols-3",
                !shared && teamCards.length % 4 === 0 && "lg:grid-cols-4",
              )}
            >
              {teamCards.map(({ photo, members }, index) => (
                <li
                  key={index}
                  data-reveal-item=""
                  className={cn("flex gap-4", shared ? "flex-col" : "items-center sm:flex-col sm:items-stretch")}
                >
                  {photo ? (
                    <Media
                      asset={{
                        src: pictureUrl(photo),
                        alt: members.map((member) => `${member.name}, ${member.role}`).join("; "),
                        label: members.map((member) => member.name).join(", "),
                        ratio: shared ? "photo" : "square",
                      }}
                      sizes={shared ? "(min-width: 40rem) 50vw, 100vw" : "(min-width: 64rem) 25vw, (min-width: 40rem) 33vw, 6rem"}
                      className={shared ? undefined : "w-24 shrink-0 sm:w-auto"}
                      // Uploads come from Supabase Storage, already scaled down.
                      unoptimized={photo.kind === "upload"}
                    />
                  ) : (
                    // No photo yet: the first letter of the name in gold on the logo's navy, instead of an empty frame.
                    <div
                      aria-hidden="true"
                      className={cn(
                        "ink flex shrink-0 items-center justify-center rounded-lg",
                        shared ? "aspect-photo" : "aspect-square w-24 sm:w-auto",
                      )}
                    >
                      <span className="font-heading text-4xl font-semibold text-hero-gold sm:text-6xl">
                        {members[0].name.trim().charAt(0).toUpperCase()}
                      </span>
                    </div>
                  )}
                  <div className={cn("flex flex-col gap-4", !shared && "sm:border-t sm:border-border sm:pt-4")}>
                    {members.map((member, i) => (
                      <div key={i} className="flex flex-col gap-0.5">
                        <p className="font-heading text-lg font-bold tracking-tight md:text-xl">{member.name}</p>
                        <p className="text-sm text-muted">{member.role}</p>
                      </div>
                    ))}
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
                <li key={index} className="flex flex-col gap-2 py-6 md:pb-8">
                  <h3 className="text-xl font-extrabold tracking-display md:text-2xl">{item.title}</h3>
                  <RichText html={item.body} className="gap-2 text-muted" />
                </li>
              ))}
            </ul>
          </div>
        </Section>
      </Band>

      {/* Our Commitment: the page's closing promise on the logo's navy, signed with the motto. */}
      <Section aria-labelledby="commitment-heading">
        <div className="ink relative isolate overflow-hidden rounded-xl px-6 py-12 md:px-12 md:py-16">
          <div aria-hidden="true" className="pointer-events-none absolute -right-40 -bottom-40 -z-10 w-xl opacity-25 md:-right-20">
            <CompassStar className="compass-turn w-full" lightClassName="fill-hero-gold" shadeClassName="fill-hero-ink/40" />
          </div>
          <div className="flex max-w-2xl flex-col gap-5">
            <p className="eyebrow text-hero-gold">{t.commitment.signature}</p>
            <h2 id="commitment-heading" className="text-3xl md:text-4xl">
              {t.commitment.title}
            </h2>
            {t.commitment.body.map((paragraph) => (
              <p key={paragraph} className="text-lg text-muted">
                {paragraph}
              </p>
            ))}
            <p className="mt-2 font-heading text-2xl text-hero-gold md:text-3xl">{t.commitment.motto}</p>
          </div>
        </div>
      </Section>

      <CtaBanner
        title={t.cta.title}
        buttonLabel={t.cta.button}
        href="/contact"
      />
    </>
  );
}
