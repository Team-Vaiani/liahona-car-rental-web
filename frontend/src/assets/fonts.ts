import { DM_Sans, Jost } from "next/font/google";

/**
 * Fonts. Self-hosted via next/font (no runtime request to Google, no layout shift).
 * Jost carries headings: a geometric sans in the spirit of Futura, close to the Liahona logo's lettering.
 * DM Sans carries body text, labels, buttons and data. Both feed tokens.css (--font-heading / --font-body)
 * as CSS variables, so the rest of the app never imports a font directly.
 */
const headingFont = Jost({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-designer-heading",
  display: "swap",
});

const bodyFont = DM_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-designer-body",
  display: "swap",
});

export const fontClassNames = `${headingFont.variable} ${bodyFont.variable}`;
