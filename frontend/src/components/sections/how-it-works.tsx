import { Reveal, Section, SectionHeading } from "@/components/ui";

/**
 * The booking steps as four cards in a row (two by two on tablets, a column on phones). Each opens with its
 * number in a gold-ringed disc and a hairline that runs to the card's edge, so the four read as one route.
 * The cards settle in turn on first view.
 */
export function HowItWorks({
  eyebrow,
  title,
  steps,
}: {
  eyebrow?: string;
  title: string;
  steps: readonly { title: string; body: string }[];
}) {
  return (
    <Section aria-labelledby="how-it-works-heading">
      <SectionHeading id="how-it-works-heading" eyebrow={eyebrow} title={title} />
      <Reveal as="ol" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 lg:gap-5">
        {steps.map((step, index) => (
          <li
            key={step.title}
            data-reveal-item=""
            className="flex flex-col gap-4 rounded-lg border border-border bg-card p-6 shadow-sm"
          >
            <div aria-hidden="true" className="flex items-center gap-3">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-full border-2 border-accent font-heading text-base font-semibold text-step-numeral tabular-nums">
                {String(index + 1).padStart(2, "0")}
              </span>
              <span className="h-px flex-1 bg-border" />
            </div>
            <h3 className="text-lg">{step.title}</h3>
            <p className="text-muted">{step.body}</p>
          </li>
        ))}
      </Reveal>
    </Section>
  );
}
