import Link from "next/link";
import { Button, PageHeader, Section } from "@/components/ui";
import { content } from "@/content";

/** "Page Not Found", without the header and footer. */
export function PageNotFound() {
  return (
    <Section>
      <div className="flex flex-col items-start gap-8">
        <PageHeader display title={content.states.notFoundTitle} description={content.states.notFoundDescription} />
        <Button asChild variant="outline" size="lg">
          <Link href="/">{content.states.backHome}</Link>
        </Button>
      </div>
    </Section>
  );
}
