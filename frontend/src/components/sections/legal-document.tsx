import { Alert, PageHeader, Section } from "@/components/ui";
import { content } from "@/content";
import { RichText } from "./rich-text";

export interface LegalDocumentProps {
  title: string;
  subtitle?: string;
  /** Formatted text from the Website editor: a Heading per section, then its paragraphs and lists. */
  html: string;
  /** Still the built-in placeholder text: says so beside the title. */
  placeholder: boolean;
}

/**
 * A legal page. Wide screens: the title (and, until the company saves its own text in the Website editor,
 * the "placeholder" notice) stay in view on the left while the text runs down the right, each Heading
 * opening on a rule like a ledger, kept to a readable measure.
 */
export function LegalDocument({ title, subtitle, html, placeholder }: LegalDocumentProps) {
  return (
    <Section>
      <div className="grid gap-10 lg:grid-cols-12 lg:gap-12">
        <div className="flex flex-col gap-6 lg:sticky lg:top-28 lg:col-span-4 lg:self-start">
          <PageHeader title={title} description={subtitle || undefined} />
          {placeholder && <Alert variant="warning" title={content.legal.notice} />}
        </div>

        <RichText
          html={html}
          className={
            "max-w-prose border-b border-border pb-8 text-muted lg:col-span-8 " +
            "[&_h2]:mt-5 [&_h2]:border-t [&_h2]:border-border [&_h2]:pt-8 [&_h2]:text-xl [&_h2]:font-bold [&_h2]:tracking-tight [&_h2]:text-foreground [&_h2:first-child]:mt-0 " +
            "[&_h3]:mt-2 [&_h3]:text-lg [&_h3]:font-semibold [&_h3]:text-foreground"
          }
        />
      </div>
    </Section>
  );
}
