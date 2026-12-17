import { format, parseISO } from "date-fns";
import Link from "next/link";
import { ArrowLink, Section, VideoPlayer } from "@/components/ui";
import { content } from "@/content";
import type { PublicVlog } from "@/lib/vlogs";

const t = content.home.vlogs;
const player = content.vlogs.player;

/**
 * "ELA's Vlogs" on the home page, under "Car Renters with Actual Units": the newest vlog from Website editor →
 * Vlogs (the first of listVlogs, newest first). It never plays by itself: VideoPlayer shows only Bunny's
 * thumbnail until the visitor presses play. With no vlog published yet, the section is left out.
 */
export function LatestVlog({ vlog }: { vlog: PublicVlog | undefined }) {
  if (!vlog) return null;
  return (
    <Section variant="ruled" aria-labelledby="vlogs-heading">
      <div className="mb-8 flex flex-col gap-2 md:mb-10 md:flex-row md:items-end md:justify-between md:gap-6">
        <h2 id="vlogs-heading">{t.title}</h2>
        <ArrowLink href="/vlogs" className="self-start md:self-auto">
          {t.viewAll}
        </ArrowLink>
      </div>
      <div className="mx-auto flex max-w-4xl flex-col gap-4">
        <VideoPlayer
          poster={vlog.poster}
          duration={vlog.durationLabel}
          playLabel={player.play(vlog.title)}
          embedUrl={vlog.embedUrl}
          title={vlog.title}
          note={vlog.embedUrl ? undefined : player.placeholderNote}
          sizes="(min-width: 56rem) 56rem, 100vw"
        />
        <div className="flex flex-col gap-1">
          <h3 className="text-lg font-bold md:text-xl">
            <Link href={`/vlogs/${vlog.slug}`} className="no-underline hover:underline">
              {vlog.title}
            </Link>
          </h3>
          <p className="text-sm text-muted">
            {content.vlogs.uploadedBy(vlog.author)} ·{" "}
            <time dateTime={vlog.uploadedOn}>{format(parseISO(vlog.uploadedOn), "MMMM d, yyyy")}</time>
          </p>
        </div>
      </div>
    </Section>
  );
}
