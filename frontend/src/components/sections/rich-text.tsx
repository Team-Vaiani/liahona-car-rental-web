import { cn } from "@/lib/cn";
import { cleanRichText } from "@/lib/rich-text";

/**
 * Formatted text from the Website editor, cleaned (src/lib/rich-text.ts) and styled: paragraphs spaced,
 * lists with markers, links underlined, headings for the legal pages. Server component.
 */
export function RichText({ html, className }: { html: string; className?: string }) {
  return (
    <div
      className={cn(
        "flex flex-col gap-3",
        "[&_a]:text-link [&_a]:underline [&_a]:underline-offset-4 [&_a:hover]:no-underline",
        "[&_ul]:list-disc [&_ol]:list-decimal [&_ul,&_ol]:flex [&_ul,&_ol]:flex-col [&_ul,&_ol]:gap-1 [&_ul,&_ol]:pl-6",
        "[&_blockquote]:border-l-2 [&_blockquote]:border-border-strong [&_blockquote]:pl-4",
        "[&_strong]:font-semibold [&_strong]:text-foreground",
        className,
      )}
      // Cleaned above: only simple formatting and safe links get through.
      dangerouslySetInnerHTML={{ __html: cleanRichText(html) }}
    />
  );
}
