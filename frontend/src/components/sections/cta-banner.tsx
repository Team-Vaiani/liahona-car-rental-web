import Link from "next/link";
import { Button, ButtonArrow, Card, Section } from "@/components/ui";

/**
 * A closing call to action: one heading and one button on a raised block, the same lift as the home page
 * booking bar and the special offers ask, so "the thing to do next" always looks the same across the site.
 */
export function CtaBanner({
  title,
  buttonLabel,
  href,
  body,
  afterBand = false,
}: {
  title: string;
  /** Optional paragraphs under the heading, for a banner that says a little more before its button. */
  body?: string[];
  buttonLabel: string;
  href: string;
  /** Sections end in padding, so the banner adds none on top; straight after a tinted band it needs its own. */
  afterBand?: boolean;
}) {
  return (
    <Section aria-labelledby="cta-heading" className={afterBand ? undefined : "pt-0 md:pt-0"}>
      <Card
        variant="raised"
        // The brand's gold, so the last ask on a page is the warmest thing on it.
        className="gap-5 border-accent bg-accent p-6 text-accent-foreground sm:flex-row sm:items-center sm:justify-between sm:gap-8 md:px-10 md:py-10"
      >
        <div className="flex flex-col gap-2">
          <h2 id="cta-heading" className="text-2xl font-extrabold tracking-display text-accent-foreground md:text-3xl">
            {title}
          </h2>
          {body?.map((paragraph) => (
            <p key={paragraph} className="max-w-prose text-accent-foreground">
              {paragraph}
            </p>
          ))}
        </div>
        {/* Hover: the button rises a step onto a deeper shadow while its arrow nudges forward; the press
            scale settles it back. Full width on phones, where it is a thumb target. */}
        <Button
          asChild
          size="lg"
          variant="primary"
          className="w-full shrink-0 hover:shadow-lg sm:w-auto motion-safe:hover:-translate-y-0.5"
        >
          <Link href={href}>
            {buttonLabel}
            <ButtonArrow />
          </Link>
        </Button>
      </Card>
    </Section>
  );
}
