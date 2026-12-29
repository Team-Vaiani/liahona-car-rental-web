import { z } from "zod";
import { content } from "@/content";
import type { LegalBlock, LegalText } from "@/content/legal";

/**
 * The parts of the public website staff can change on Admin → Website editor, saved in the database
 * (site_content, backend/supabase/migrations/…_site_content.sql). Each part falls back to the built-in
 * text below, field by field, so the website looks as before until something is saved.
 *
 * Fields marked "formatted" are HTML from the editor (src/features/website/components/rich-text-editor.tsx).
 * They are cleaned before they are shown (src/lib/rich-text.ts), so only simple formatting gets through.
 */

/** A picture on the website: a file shipped with the website, an upload in the site-images bucket, or none. */
export const pictureSchema = z.union([
  z.object({ kind: z.literal("static"), src: z.string().startsWith("/") }),
  z.object({ kind: z.literal("upload"), path: z.string().min(1) }),
  z.null(),
]);
export type Picture = z.infer<typeof pictureSchema>;

/** A spot on the map (the office), with the name shown for it. */
export const mapSpotSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  label: z.string(),
});
export type MapSpot = z.infer<typeof mapSpotSchema>;

/**
 * A logo file uploaded on the Branding tab (Website editor), kept as supplied (PNG, WebP or JPEG, so see-through
 * logos stay see-through), with its size in pixels, which sets its shape on the page.
 */
export const logoFileSchema = z.object({
  kind: z.literal("upload"),
  path: z.string().min(1),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
});
export type LogoFile = z.infer<typeof logoFileSchema>;

const generalSchema = z.object({
  /** The logo in the header and footer. None: the built-in one (public/images/logo.png). */
  logo: logoFileSchema.nullable(),
  /**
   * The logo in dark mode and in the emails' dark header. None: the main logo above if one was uploaded,
   * otherwise the built-in dark one (public/images/logo-dark.png).
   */
  logoDark: logoFileSchema.nullable(),
  /** The square logo shown when a link to the site is shared, and to Google. None: public/images/logo-square.png. */
  shareLogo: logoFileSchema.nullable(),
  /** Under "Call us" in the footer, and on the Contact page unless it has its own. */
  phone: z.string(),
  /** Formatted. Under the logo in the footer. */
  tagline: z.string(),
});

const aboutSchema = z.object({
  /** The story's opening line, set large (plain text: it is the section's heading). */
  lead: z.string(),
  /** Formatted. The rest of the story, beside the opening line. */
  story: z.string(),
  teamTitle: z.string(),
  team: z.array(z.object({ name: z.string(), role: z.string(), photo: pictureSchema })),
  valuesTitle: z.string(),
  /** Each value's text is formatted. */
  values: z.array(z.object({ title: z.string(), body: z.string() })),
});

const contactSchema = z.object({
  /** Show the phone number from "Call us" (general), or this page's own. */
  useGeneralPhone: z.boolean(),
  phone: z.string(),
  /** Formatted. */
  hours: z.string(),
  /** Formatted. */
  address: z.string(),
  /** Beside the details: the empty placeholder, a photo of the office, or a map with its pin. */
  media: z.enum(["placeholder", "photo", "map"]),
  photo: pictureSchema,
  photoAlt: z.string(),
  map: mapSpotSchema.nullable(),
});

const legalSchema = z.object({
  title: z.string(),
  subtitle: z.string(),
  /** Formatted, with headings. */
  body: z.string(),
});

export const SITE_CONTENT_SCHEMAS = {
  general: generalSchema,
  about: aboutSchema,
  contact: contactSchema,
  privacy: legalSchema,
  terms: legalSchema,
} as const;

export type SiteContentKey = keyof typeof SITE_CONTENT_SCHEMAS;
export const SITE_CONTENT_KEYS = Object.keys(SITE_CONTENT_SCHEMAS) as SiteContentKey[];

export type GeneralContent = z.infer<typeof generalSchema>;
export type AboutContent = z.infer<typeof aboutSchema>;
export type ContactContent = z.infer<typeof contactSchema>;
export type LegalContent = z.infer<typeof legalSchema>;

export interface SiteContent {
  general: GeneralContent;
  about: AboutContent;
  contact: ContactContent;
  privacy: LegalContent;
  terms: LegalContent;
}

// ---------------------------------------------------------------------------
// The built-in text (what the website showed before the editor existed)
// ---------------------------------------------------------------------------

const escapeHtml = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const paragraphs = (lines: readonly string[]) => lines.map((line) => `<p>${escapeHtml(line)}</p>`).join("");

/** Escaped text, with [text](https://…) as a link. */
const legalInline = (text: string) => escapeHtml(text).replace(/\[([^\]]+)\]\((https:\/\/[^)\s]+)\)/g, '<a href="$2">$1</a>');
const legalBlock = (block: LegalBlock) => {
  if (typeof block === "string") return `<p>${legalInline(block)}</p>`;
  if ("heading" in block) return `<h3>${legalInline(block.heading)}</h3>`;
  return `<ul>${block.list.map((item) => `<li><p>${legalInline(item)}</p></li>`).join("")}</ul>`;
};
const legalBody = ({ intro, sections }: LegalText) =>
  intro.map(legalBlock).join("") +
  sections.map((section) => `<h2>${escapeHtml(section.title)}</h2>${section.body.map(legalBlock).join("")}`).join("");

/**
 * The team photos shipped with the website, in the order of content.about.team.members. Neighbours with the same
 * photo share one card on the About page (groupTeam below).
 */
const TEAM_PHOTO_FILES: string[] = [
  "/images/team/megan-allen.webp",
  "/images/team/megan-allen.webp",
  "/images/team/peter-erika.webp",
  "/images/team/peter-erika.webp",
];

type TeamMember = SiteContent["about"]["team"][number];
export interface TeamCard {
  photo: Picture;
  members: TeamMember[];
}

const samePicture = (a: Picture, b: Picture) => a !== null && b !== null && JSON.stringify(a) === JSON.stringify(b);

/** The About page's team cards: neighbours who are in the same photo share a card, everyone else gets their own. */
export function groupTeam(team: TeamMember[]): TeamCard[] {
  const cards: TeamCard[] = [];
  for (const member of team) {
    const last = cards.at(-1);
    if (last && samePicture(last.photo, member.photo)) last.members.push(member);
    else cards.push({ photo: member.photo, members: [member] });
  }
  return cards;
}

const [storyLead, ...storyRest] = content.about.story.body;

export const DEFAULT_SITE_CONTENT: SiteContent = {
  general: {
    logo: null,
    logoDark: null,
    shareLogo: null,
    phone: content.site.contactPhone,
    tagline: paragraphs([content.site.description]),
  },
  about: {
    lead: storyLead,
    story: paragraphs(storyRest),
    teamTitle: content.about.team.title,
    team: content.about.team.members.map((member, index) => ({
      name: member.name,
      role: member.role,
      photo: TEAM_PHOTO_FILES[index] ? { kind: "static", src: TEAM_PHOTO_FILES[index] } : null,
    })),
    valuesTitle: content.about.values.title,
    values: content.about.values.items.map((item) => ({ title: item.title, body: paragraphs([item.body]) })),
  },
  contact: {
    useGeneralPhone: true,
    phone: "",
    hours: paragraphs([content.contact.details.hoursValue]),
    address: paragraphs([content.contact.details.addressValue]),
    media: "placeholder",
    photo: null,
    photoAlt: content.admin.website.contact.photoAltDefault,
    map: null,
  },
  privacy: {
    title: content.legal.privacy.title,
    subtitle: content.legal.privacy.subtitle,
    body: legalBody(content.legal.privacy),
  },
  terms: {
    title: content.legal.terms.title,
    subtitle: content.legal.terms.subtitle,
    body: legalBody(content.legal.terms),
  },
};

/**
 * One saved part, field by field over the built-in text: a field that is missing or not what it should
 * be (e.g. saved by an older version of the website) shows the built-in one.
 */
function mergePart<K extends SiteContentKey>(key: K, saved: unknown): SiteContent[K] {
  const fallback = DEFAULT_SITE_CONTENT[key];
  if (!saved || typeof saved !== "object") return fallback;
  const schema = SITE_CONTENT_SCHEMAS[key] as unknown as z.ZodObject<z.ZodRawShape>;
  const merged: Record<string, unknown> = { ...fallback };
  for (const [field, fieldSchema] of Object.entries(schema.shape)) {
    const parsed = (fieldSchema as z.ZodType).safeParse((saved as Record<string, unknown>)[field]);
    if (parsed.success) merged[field] = parsed.data;
  }
  return merged as SiteContent[K];
}

/** The website's content from the saved rows (key → value), over the built-in text. */
export function siteContentFrom(rows: readonly { key: string; value: unknown }[]): SiteContent {
  const saved = Object.fromEntries(rows.map((row) => [row.key, row.value]));
  return {
    general: mergePart("general", saved.general),
    about: mergePart("about", saved.about),
    contact: mergePart("contact", saved.contact),
    privacy: mergePart("privacy", saved.privacy),
    terms: mergePart("terms", saved.terms),
  };
}

/** The Contact page's phone number: its own, or the one under "Call us". */
export function contactPhone(site: Pick<SiteContent, "general" | "contact">): string {
  return site.contact.useGeneralPhone || !site.contact.phone.trim() ? site.general.phone : site.contact.phone;
}

/** A phone number as a tel: link. */
export const phoneHref = (phone: string) => `tel:${phone.replace(/[^+\d]/g, "")}`;

/** "0907 807 5876 / 0961 891 8598" → each number on its own, so each gets its own tap-to-call link. */
export const phoneNumbers = (phone: string) =>
  phone
    .split(/\s*[/,;]\s*|\s+or\s+/i)
    .map((number) => number.trim())
    .filter(Boolean);
