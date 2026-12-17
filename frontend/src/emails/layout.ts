import { content } from "@/content";
import { SITE_URL } from "@/lib/site";

/**
 * The frame every email shares: logo header, one message, one button, footer.
 *
 * Email apps (Gmail, Outlook, Apple Mail) ignore most modern CSS, so this is deliberately
 * old-fashioned: tables for layout, inline styles, web-safe fonts, and a fixed light look.
 * Keep it that way when editing; test changes in a real inbox before relying on them.
 */

/** What every email is turned into: ready to hand to any email service (Resend, Postmark, SES…). */
export interface RenderedEmail {
  subject: string;
  html: string;
  /** Plain-text copy for email apps that do not show HTML, and to help avoid spam filters. */
  text: string;
}

// Liahona's palette (src/styles/tokens.css), fixed light: navy, gold and cream from the logo.
const COLORS = {
  page: "#f2efe8",
  card: "#ffffff",
  header: "#2a2f3a",
  heading: "#2a2f3a",
  body: "#3a3f4a",
  muted: "#6b6f7a",
  border: "#e2ddd1",
  panel: "#f8f6f1",
  button: "#2a2f3a", /* the logo's navy; cream on it is 11.7:1 */
  buttonText: "#f2efe8",
  price: "#7a4f1a",
  notice: "#f6ead8",
  noticeText: "#5c3a12",
} as const;

const FONT = "-apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";

/** Escapes text from the booking (names, reasons…) so it can never break or inject into the HTML. */
export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** A label/value list (the booking summary). The last row can be shown as the total. */
export interface SummaryRow {
  label: string;
  value: string;
  /** A second, smaller line under the value (e.g. the pick-up address). */
  detail?: string;
  emphasis?: boolean;
}

export interface EmailParts {
  subject: string;
  /** The grey line many inboxes show after the subject. */
  preheader: string;
  heading: string;
  greeting?: string;
  /** Paragraphs before the summary. */
  intro: string[];
  /** A highlighted box (e.g. the reason photos were rejected). */
  notice?: { title: string; body: string };
  /** A one-time code shown large (the login code), with the words before it. */
  code?: { label: string; value: string };
  summary?: SummaryRow[];
  /** A second table under the summary, with its own title and small print (the payment receipt). */
  receipt?: { title: string; rows: SummaryRow[]; note?: string };
  /** Paragraphs after the summary, before the button. */
  outro?: string[];
  button?: { label: string; url: string };
  /** Small print under the button. */
  footnote?: string;
  /** Why they got the email (the footer's last line). Defaults to the booking wording. */
  footerNote?: string;
}

const paragraph = (text: string) =>
  `<p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:${COLORS.body};">${escapeHtml(text)}</p>`;

function summaryTable(rows: SummaryRow[]): string {
  const cells = rows
    .map((row) => {
      const top = row.emphasis ? `border-top:1px solid ${COLORS.border};padding-top:10px;` : "";
      const weight = row.emphasis ? "font-weight:bold;" : "";
      const valueColor = row.emphasis ? COLORS.price : COLORS.body;
      return `<tr>
<td valign="top" style="padding:4px 0;${top}font-size:14px;white-space:nowrap;color:${row.emphasis ? COLORS.body : COLORS.muted};${weight}">${escapeHtml(row.label)}</td>
<td align="right" style="padding:4px 0 4px 12px;${top}font-size:14px;color:${valueColor};${weight}">${escapeHtml(row.value)}${
        row.detail ? `<br><span style="font-size:13px;color:${COLORS.muted};">${escapeHtml(row.detail)}</span>` : ""
      }</td>
</tr>`;
    })
    .join("");
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${COLORS.panel};border-radius:8px;margin:0 0 20px;">
<tr><td style="padding:14px 16px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${cells}</table></td></tr>
</table>`;
}

function noticeBox(notice: NonNullable<EmailParts["notice"]>): string {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${COLORS.notice};border-radius:8px;margin:0 0 20px;">
<tr><td style="padding:14px 16px;font-size:14px;line-height:1.5;color:${COLORS.noticeText};">
<p style="margin:0 0 4px;font-weight:bold;">${escapeHtml(notice.title)}</p>
<p style="margin:0;white-space:pre-wrap;">${escapeHtml(notice.body)}</p>
</td></tr>
</table>`;
}

function codeBox(code: NonNullable<EmailParts["code"]>): string {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${COLORS.panel};border-radius:8px;margin:0 0 20px;">
<tr><td align="center" style="padding:16px;">
<p style="margin:0 0 6px;font-size:13px;color:${COLORS.muted};">${escapeHtml(code.label)}</p>
<p style="margin:0;font-family:Menlo,Consolas,'Courier New',monospace;font-size:32px;font-weight:bold;letter-spacing:8px;color:${COLORS.heading};">${escapeHtml(code.value)}</p>
</td></tr>
</table>`;
}

/** A button made of a padded link, which works in every email app (including Outlook). */
function button({ label, url }: NonNullable<EmailParts["button"]>): string {
  return `<table role="presentation" cellpadding="0" cellspacing="0" align="center" style="margin:4px auto 20px;">
<tr><td style="background:${COLORS.button};border-radius:8px;">
<a href="${escapeHtml(url)}" style="display:inline-block;padding:13px 32px;font-family:${FONT};font-size:16px;font-weight:bold;color:${COLORS.buttonText};text-decoration:none;border-radius:8px;">${escapeHtml(label)}</a>
</td></tr>
</table>`;
}

/**
 * The phone number in every email's footer. The send routes set it to the one in the Website editor
 * (setEmailPhone) before rendering; the Admin → Emails previews show the built-in one.
 */
let footerPhone: string = content.site.contactPhone;
export function setEmailPhone(phone: string): void {
  if (phone.trim()) footerPhone = phone.trim();
}

export function renderEmail(parts: EmailParts): RenderedEmail {
  const t = content.emails;
  // The logo for dark backgrounds set on Website editor → Branding (src/app/brand/[file]/route.ts).
  const logoUrl = `${SITE_URL}/brand/logo-dark`;

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light only">
<title>${escapeHtml(parts.subject)}</title>
</head>
<body style="margin:0;padding:0;background:${COLORS.page};font-family:${FONT};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(parts.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${COLORS.page};">
<tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:${COLORS.card};border-radius:12px;overflow:hidden;">
<tr><td style="background:${COLORS.header};padding:18px 24px;">
<img src="${logoUrl}" width="140" alt="${escapeHtml(content.site.name)}" style="display:block;width:140px;height:auto;border:0;">
</td></tr>
<tr><td style="padding:28px 24px 8px;">
<h1 style="margin:0 0 16px;font-size:22px;line-height:1.3;color:${COLORS.heading};">${escapeHtml(parts.heading)}</h1>
${parts.greeting ? paragraph(parts.greeting) : ""}
${parts.intro.map(paragraph).join("")}
${parts.notice ? noticeBox(parts.notice) : ""}
${parts.code ? codeBox(parts.code) : ""}
${parts.summary ? summaryTable(parts.summary) : ""}
${parts.receipt ? `<h2 style="margin:0 0 8px;font-size:16px;color:${COLORS.heading};">${escapeHtml(parts.receipt.title)}</h2>${summaryTable(parts.receipt.rows)}${parts.receipt.note ? `<p style="margin:-12px 0 20px;font-size:12px;line-height:1.5;color:${COLORS.muted};">${escapeHtml(parts.receipt.note)}</p>` : ""}` : ""}
${(parts.outro ?? []).map(paragraph).join("")}
${parts.button ? button(parts.button) : ""}
${parts.footnote ? `<p style="margin:0 0 20px;font-size:13px;line-height:1.5;color:${COLORS.muted};">${escapeHtml(parts.footnote)}</p>` : ""}
</td></tr>
<tr><td style="background:${COLORS.panel};padding:16px 24px;font-size:12px;line-height:1.5;color:${COLORS.muted};">
<p style="margin:0 0 4px;">${escapeHtml(t.footer(footerPhone))}</p>
<p style="margin:0;">${escapeHtml(parts.footerNote ?? t.footerNote)}</p>
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;

  const text = [
    parts.heading,
    "",
    ...(parts.greeting ? [parts.greeting, ""] : []),
    ...parts.intro.flatMap((line) => [line, ""]),
    ...(parts.notice ? [`${parts.notice.title}:`, parts.notice.body, ""] : []),
    ...(parts.code ? [`${parts.code.label} ${parts.code.value}`, ""] : []),
    ...(parts.summary
      ? [...parts.summary.map((row) => `${row.label}: ${row.value}${row.detail ? `, ${row.detail}` : ""}`), ""]
      : []),
    ...(parts.receipt
      ? [
          parts.receipt.title,
          ...parts.receipt.rows.map((row) => `${row.label}: ${row.value}`),
          ...(parts.receipt.note ? [parts.receipt.note] : []),
          "",
        ]
      : []),
    ...(parts.outro ?? []).flatMap((line) => [line, ""]),
    ...(parts.button ? [`${parts.button.label}: ${parts.button.url}`, ""] : []),
    ...(parts.footnote ? [parts.footnote, ""] : []),
    "--",
    t.footer(footerPhone),
  ].join("\n");

  return { subject: parts.subject, html, text };
}
