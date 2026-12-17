import Image from "next/image";
import Link from "next/link";
import { format, parseISO } from "date-fns";
import { Badge, Button, ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon, Section, VideoPlayer } from "@/components/ui";
import { content } from "@/content";
import type { PublicVlog } from "@/lib/vlogs";
import { cn } from "@/lib/cn";

const t = content.vlogs;

const longDate = (iso: string) => format(parseISO(iso), "MMMM d, yyyy");
const shortDate = (iso: string) => format(parseISO(iso), "MMM d, yyyy");

/** The commenter's initials, for the round avatar beside their comment. */
function initials(name: string) {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

/** Vlogs grouped Blogspot-style: year, then month, newest first. */
function archive(vlogs: PublicVlog[]) {
  const years = new Map<string, Map<string, PublicVlog[]>>();
  for (const vlog of vlogs) {
    const date = parseISO(vlog.uploadedOn);
    const year = format(date, "yyyy");
    const month = format(date, "MMMM");
    if (!years.has(year)) years.set(year, new Map());
    const months = years.get(year)!;
    if (!months.has(month)) months.set(month, []);
    months.get(month)!.push(vlog);
  }
  return [...years.entries()].map(([year, months]) => ({
    year,
    count: [...months.values()].reduce((sum, list) => sum + list.length, 0),
    months: [...months.entries()].map(([month, list]) => ({ month, list })),
  }));
}

/**
 * One vlog's page, laid out like a modern Blogspot post: the title and who uploaded it, the video, the write-up,
 * links to the newer and older vlogs, then the comments. Beside it on wide screens (under it on phones) sit the
 * other vlogs and the archive by year and month.
 *
 * The video is Bunny Stream's player, loaded only when play is pressed (VideoPlayer). Comments are samples for
 * now, so only the built-in sample vlogs show the section.
 */
export function VlogPost({ vlogs, vlog, latest = false }: { vlogs: PublicVlog[]; vlog: PublicVlog; latest?: boolean }) {
  const index = vlogs.findIndex((other) => other.slug === vlog.slug);
  const newer = index > 0 ? vlogs[index - 1] : undefined;
  const older = index < vlogs.length - 1 ? vlogs[index + 1] : undefined;
  const others = vlogs.filter((other) => other.slug !== vlog.slug).slice(0, 4);
  const years = archive(vlogs);
  const thisYear = format(parseISO(vlog.uploadedOn), "yyyy");
  const thisMonth = format(parseISO(vlog.uploadedOn), "MMMM");

  return (
    <Section>
      <div className="grid gap-14 lg:grid-cols-12 lg:gap-12">
        <article aria-labelledby="vlog-title" className="flex min-w-0 flex-col gap-6 md:gap-8 lg:col-span-8">
          <header className="flex flex-col gap-2 md:gap-3">
            <p className="flex items-center gap-2 text-sm font-semibold">
              <Link href="/vlogs" className="text-link no-underline hover:underline">
                {t.eyebrow}
              </Link>
              {latest && (
                <Badge variant="solid" className="font-semibold">
                  {t.latest}
                </Badge>
              )}
            </p>
            <h1 id="vlog-title" className="text-3xl font-extrabold text-balance tracking-display sm:text-4xl md:text-5xl">
              {vlog.title}
            </h1>
            <p className="text-sm text-muted md:text-base">
              {t.uploadedBy(vlog.author)} · <time dateTime={vlog.uploadedOn}>{longDate(vlog.uploadedOn)}</time>
            </p>
          </header>

          <VideoPlayer
            poster={vlog.poster}
            duration={vlog.durationLabel}
            playLabel={t.player.play(vlog.title)}
            embedUrl={vlog.embedUrl}
            title={vlog.title}
            note={vlog.embedUrl ? undefined : t.player.placeholderNote}
            sizes="(min-width: 64rem) 60vw, 100vw"
            priority
          />

          <div className="flex max-w-prose flex-col gap-4 md:text-lg">
            {vlog.description.map((paragraph, i) => (
              <p key={i}>{paragraph}</p>
            ))}
          </div>

          {(newer || older) && (
            <nav aria-label="Other vlogs" className="grid gap-3 sm:grid-cols-2">
              {newer ? (
                <Link
                  href={`/vlogs/${newer.slug}`}
                  className="group flex flex-col gap-1 rounded-md border border-border bg-card p-3 text-sm no-underline md:p-4 md:text-base transition-colors hover:border-primary"
                >
                  <span className="flex items-center gap-1 text-sm font-semibold text-link">
                    <ChevronLeftIcon aria-hidden="true" className="size-4" />
                    {t.newerVlog}
                  </span>
                  <span className="font-semibold text-foreground">{newer.title}</span>
                </Link>
              ) : (
                <span className="hidden sm:block" />
              )}
              {older && (
                <Link
                  href={`/vlogs/${older.slug}`}
                  className="group flex flex-col gap-1 rounded-md border border-border bg-card p-3 text-right text-sm md:p-4 md:text-base no-underline transition-colors hover:border-primary"
                >
                  <span className="flex items-center justify-end gap-1 text-sm font-semibold text-link">
                    {t.olderVlog}
                    <ChevronRightIcon aria-hidden="true" className="size-4" />
                  </span>
                  <span className="font-semibold text-foreground">{older.title}</span>
                </Link>
              )}
            </nav>
          )}

          {vlog.comments && (
          <section aria-labelledby="comments-heading" className="flex flex-col gap-5 border-t border-border pt-6 md:gap-6 md:pt-8">
            <h2 id="comments-heading" className="flex items-center gap-3 text-2xl font-extrabold tracking-display md:text-3xl">
              {t.comments.title}
              <Badge variant="neutral" className="text-sm">
                {vlog.comments.length}
              </Badge>
            </h2>

            <div className="flex flex-col gap-4 rounded-lg border border-border bg-card p-4 sm:flex-row md:p-5 sm:items-center sm:justify-between">
              <div className="flex flex-col gap-1">
                <p className="font-heading font-bold md:text-lg">{t.comments.joinTitle}</p>
                <p className="text-sm text-muted">{t.comments.joinBody}</p>
              </div>
              <div className="flex shrink-0 gap-2">
                <Button asChild variant="outline" size="sm">
                  <Link href="/login">{t.comments.login}</Link>
                </Button>
                <Button asChild variant="accent" size="sm">
                  <Link href="/signup">{t.comments.signup}</Link>
                </Button>
              </div>
            </div>

            {vlog.comments.length === 0 ? (
              <p className="text-muted">{t.comments.empty}</p>
            ) : (
              <ul className="flex flex-col">
                {vlog.comments.map((comment, i) => (
                  <li key={i} className={cn("flex gap-3 py-4 md:gap-4 md:py-5", i > 0 && "border-t border-border")}>
                    <span
                      aria-hidden="true"
                      className="grid size-9 shrink-0 place-items-center rounded-full bg-secondary font-heading text-sm font-bold text-secondary-foreground md:size-11 md:text-base"
                    >
                      {initials(comment.name)}
                    </span>
                    <figure className="flex min-w-0 flex-col gap-2">
                      <blockquote className="md:text-lg">&ldquo;{comment.body}&rdquo;</blockquote>
                      <figcaption className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted">
                        <span>
                          — <span className="font-semibold text-foreground">{comment.name}</span>
                        </span>
                        {comment.bookings ? (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{t.comments.bookingsMade(comment.bookings)}</span>
                          </>
                        ) : null}
                        <span aria-hidden="true">·</span>
                        <time dateTime={comment.postedAt}>{shortDate(comment.postedAt)}</time>
                      </figcaption>
                    </figure>
                  </li>
                ))}
              </ul>
            )}
          </section>
          )}
        </article>

        <aside className="flex flex-col gap-10 lg:col-span-4">
          <section aria-labelledby="more-vlogs-heading" className="flex flex-col gap-4">
            <h2 id="more-vlogs-heading" className="text-xl font-extrabold tracking-display md:text-2xl">
              {t.sidebar.moreTitle}
            </h2>
            <ul className="flex flex-col gap-4">
              {others.map((other) => (
                <li key={other.slug}>
                  <Link href={`/vlogs/${other.slug}`} className="group flex gap-3 text-sm no-underline md:text-base">
                    <span className="relative aspect-video w-28 shrink-0 overflow-hidden rounded-md border border-border bg-player sm:w-40 lg:w-32">
                      {other.poster.src && (
                      <Image
                        src={other.poster.src}
                        alt=""
                        fill
                        unoptimized={other.poster.src.startsWith("http")}
                        sizes="10rem"
                        className="object-cover transition-transform duration-(--duration-base) ease-out group-hover:scale-105"
                      />
                      )}
                      <span className="absolute right-1 bottom-1 rounded-sm bg-player-scrim px-1.5 text-xs font-semibold text-player-ink tabular-nums">
                        {other.durationLabel}
                      </span>
                    </span>
                    <span className="flex min-w-0 flex-col gap-1">
                      <span className="line-clamp-2 font-semibold text-foreground group-hover:text-link group-hover:underline">
                        {other.title}
                      </span>
                      <span className="text-xs text-muted md:text-sm">
                        {other.author} · {shortDate(other.uploadedOn)}
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>

          <section aria-labelledby="archive-heading" className="flex flex-col gap-3 border-t border-border pt-8">
            <h2 id="archive-heading" className="text-xl font-extrabold tracking-display md:text-2xl">
              {t.sidebar.archiveTitle}
            </h2>
            <ul className="flex flex-col gap-1">
              {years.map(({ year, count, months }) => (
                <li key={year}>
                  <details open={year === thisYear} className="group/year">
                    <summary className="flex cursor-pointer list-none items-center gap-2 rounded-md py-1.5 font-semibold [&::-webkit-details-marker]:hidden">
                      <ChevronDownIcon aria-hidden="true" className="size-4 -rotate-90 transition-transform group-open/year:rotate-0" />
                      {year} <span className="font-normal text-muted">({count})</span>
                    </summary>
                    <ul className="ml-2 flex flex-col border-l border-border pl-4">
                      {months.map(({ month, list }) => (
                        <li key={month}>
                          <details open={year === thisYear && month === thisMonth} className="group/month">
                            <summary className="flex cursor-pointer list-none items-center gap-2 rounded-md py-1.5 [&::-webkit-details-marker]:hidden">
                              <ChevronDownIcon aria-hidden="true" className="size-4 -rotate-90 transition-transform group-open/month:rotate-0" />
                              {month} <span className="text-muted">({list.length})</span>
                            </summary>
                            <ul className="flex flex-col gap-1 pb-2 pl-6">
                              {list.map((item) => (
                                <li key={item.slug}>
                                  <Link
                                    href={`/vlogs/${item.slug}`}
                                    aria-current={item.slug === vlog.slug ? "page" : undefined}
                                    className={cn(
                                      "text-sm text-link no-underline hover:underline",
                                      item.slug === vlog.slug && "font-semibold text-foreground",
                                    )}
                                  >
                                    {item.title}
                                  </Link>
                                </li>
                              ))}
                            </ul>
                          </details>
                        </li>
                      ))}
                    </ul>
                  </details>
                </li>
              ))}
            </ul>
          </section>
        </aside>
      </div>
    </Section>
  );
}
