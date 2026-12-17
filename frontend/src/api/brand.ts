import { BUILT_IN_LOGO, type BrandLogo, type LogoImage } from "@/lib/brand";
import type { GeneralContent, LogoFile } from "@/lib/site-content";
import { db, SITE_IMAGES_BUCKET } from "./supabase";

/**
 * The logos in use: the ones uploaded on Website editor → Branding, or else the files shipped with the website
 * (public/images/brand/logo.png, logo-dark.png and logo-square.png, set in assets/config.ts and lib/seo.ts).
 */

/** The square logo shipped with the website (link previews, Google). */
export const BUILT_IN_SHARE_LOGO = "/images/brand/logo-square.png";

/** An uploaded logo's public link in the site-images bucket. */
export function logoFileUrl(file: LogoFile): string {
  return db().storage.from(SITE_IMAGES_BUCKET).getPublicUrl(file.path).data.publicUrl;
}

const uploaded = (file: LogoFile): LogoImage => ({ src: logoFileUrl(file), width: file.width, height: file.height, uploaded: true });

/**
 * The header and footer logo. A new main logo replaces the built-in dark one too (it belongs to the old logo),
 * unless a dark mode version is uploaded as well.
 */
export function brandLogo(general: Pick<GeneralContent, "logo" | "logoDark">): BrandLogo {
  const light = general.logo ? uploaded(general.logo) : BUILT_IN_LOGO.light;
  const dark = general.logoDark ? uploaded(general.logoDark) : general.logo ? null : BUILT_IN_LOGO.dark;
  return { light, dark };
}

/** Where the logo for dark backgrounds (dark mode, the emails' header) is: a link or a path on the website. */
export function darkLogoSrc(general: Pick<GeneralContent, "logo" | "logoDark">): string | null {
  const logo = brandLogo(general);
  return (logo.dark ?? logo.light)?.src ?? null;
}

/** Where the square logo is: a link or a path on the website. */
export function shareLogoSrc(general: Pick<GeneralContent, "shareLogo">): string {
  return general.shareLogo ? logoFileUrl(general.shareLogo) : BUILT_IN_SHARE_LOGO;
}
