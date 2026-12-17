import type { ElementType, HTMLAttributes, ReactNode } from "react";
import { cn } from "@/lib/cn";

export type ContainerSize = "page" | "narrow" | "form";

const containerSizes: Record<ContainerSize, string> = {
  page: "max-w-page",
  narrow: "max-w-narrow",
  form: "max-w-form",
};

/** Centers content and applies the page gutter and max width. */
export function Container({
  size = "page",
  as: Tag = "div",
  className,
  ...props
}: HTMLAttributes<HTMLElement> & { size?: ContainerSize; as?: ElementType }) {
  return <Tag className={cn("mx-auto w-full px-gutter", containerSizes[size], className)} {...props} />;
}

/** "ruled" opens the section with a hairline rule: the default way to separate sections on public pages. */
export type SectionVariant = "default" | "ruled";

/** A full-width band of a page with consistent vertical spacing. */
export function Section({
  variant = "default",
  size = "page",
  className,
  containerClassName,
  children,
  ...props
}: HTMLAttributes<HTMLElement> & {
  variant?: SectionVariant;
  size?: ContainerSize;
  containerClassName?: string;
}) {
  if (variant === "ruled") {
    return (
      // No top padding: the rule sits where the previous section's bottom padding ends.
      <section className={cn("pb-section md:pb-section-lg", className)} {...props}>
        <Container size={size} className={containerClassName}>
          <div aria-hidden="true" className="mb-section border-t border-border md:mb-section-lg" />
          {children}
        </Container>
      </section>
    );
  }

  return (
    <section className={cn("py-section md:py-section-lg", className)} {...props}>
      <Container size={size} className={containerClassName}>
        {children}
      </Container>
    </section>
  );
}

/**
 * A full-width tinted band that groups several sections into one zone (e.g. the home page's vehicles
 * and how-it-works). Use once or twice per page at most: it marks a change of subject, not every section.
 *
 * "continuous" has no top rule: its tint rises out of the section above (see .band-continuous), so a
 * hero backdrop can fade through its top edge instead of being cut by it. It is positioned, so its
 * content always paints above that backdrop.
 */
export function Band({
  variant = "default",
  className,
  children,
  ...props
}: HTMLAttributes<HTMLDivElement> & { variant?: "default" | "continuous" }) {
  return (
    <div
      className={cn(
        variant === "continuous" ? "band-continuous relative border-b border-border" : "border-y border-border bg-surface",
        className,
      )}
      {...props}
    >
      {children}
    </div>
  );
}

/**
 * The brand's title mark: a short gold rule with the eyebrow beside it. Opens page titles and section headings,
 * so every page starts the same way.
 */
function TitleMark({ eyebrow }: { eyebrow?: string }) {
  return (
    <p className="flex items-center gap-3">
      <span aria-hidden="true" className="h-0.5 w-10 rounded-full bg-accent" />
      {eyebrow && <span className="eyebrow text-price">{eyebrow}</span>}
    </p>
  );
}

/** A section's heading block: the title mark, an <h2>, an optional line under it, and an action on the right. */
export function SectionHeading({
  id,
  eyebrow,
  title,
  description,
  action,
  className,
}: {
  id: string;
  eyebrow?: string;
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("mb-8 flex flex-col gap-4 md:mb-10 md:flex-row md:items-end md:justify-between md:gap-6", className)}>
      <div className="flex flex-col gap-3">
        <TitleMark eyebrow={eyebrow} />
        <h2 id={id} className="text-3xl md:text-4xl">
          {title}
        </h2>
        {description && <p className="max-w-prose text-muted">{description}</p>}
      </div>
      {action && <div className="self-start md:self-auto">{action}</div>}
    </div>
  );
}

/** Page title block: the title mark, one <h1>, optional description and action buttons. */
export function PageHeader({
  title,
  eyebrow,
  description,
  actions,
  className,
  display = false,
}: {
  title: string;
  /** A short capitalised label beside the gold rule above the title. */
  eyebrow?: string;
  description?: string;
  actions?: ReactNode;
  className?: string;
  /** Set the title in display type (the home hero's size), for a page that is carried by its type alone. */
  display?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex flex-col gap-4 md:flex-row md:items-end md:justify-between",
        className,
      )}
    >
      <div className={cn("flex flex-col", display ? "gap-4" : "gap-3")}>
        <TitleMark eyebrow={eyebrow} />
        <h1 className={display ? "text-display" : "text-4xl font-extrabold tracking-display md:text-5xl"}>{title}</h1>
        {description && <p className="max-w-prose text-lg text-muted">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}
