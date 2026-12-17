import sanitizeHtml from "sanitize-html";

/**
 * SERVER ONLY (it pulls in an HTML parser). Cleans formatted text saved in the Website editor before the
 * website shows it: only the formatting the editor offers gets through (paragraphs, bold, italic,
 * underline, strikethrough, lists, quotes, headings, links), never scripts, styles or other markup, even
 * if someone writes to the database directly.
 */

const ALLOWED_TAGS = ["p", "br", "strong", "b", "em", "i", "u", "s", "ul", "ol", "li", "blockquote", "h2", "h3", "a"];

export function cleanRichText(html: string): string {
  return sanitizeHtml(html, {
    allowedTags: ALLOWED_TAGS,
    allowedAttributes: { a: ["href", "target", "rel"] },
    allowedSchemes: ["http", "https", "mailto", "tel"],
    allowProtocolRelative: false,
    transformTags: {
      // Links to other websites open in a new tab, without giving that page access to this one.
      a: (tagName, attribs) => {
        const href = attribs.href ?? "";
        const external = /^https?:\/\//i.test(href);
        const linkAttribs: sanitizeHtml.Attributes = external ? { href, target: "_blank", rel: "noopener noreferrer" } : { href };
        return { tagName, attribs: linkAttribs };
      },
    },
  });
}

/** The same text without any formatting, e.g. for a page's meta description. */
export function plainText(html: string): string {
  return sanitizeHtml(html.replace(/<\/(p|li|h2|h3)>/g, " "), { allowedTags: [], allowedAttributes: {} })
    .replace(/\s+/g, " ")
    .trim();
}
