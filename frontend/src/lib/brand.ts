import { logo as builtIn } from "@/assets/config";

/** The logos the website shows (see api/brand.ts for the ones set on Website editor → Branding). */

export interface LogoImage {
  src: string;
  width: number;
  height: number;
  /** An upload in Storage: shown as is, not re-encoded by Next. */
  uploaded: boolean;
}

export interface BrandLogo {
  /** None: the plain-text wordmark. */
  light: LogoImage | null;
  /** Dark mode's own file. None: the light one is used in both themes. */
  dark: LogoImage | null;
}

/** The built-in pair, as before the Branding tab existed. */
export const BUILT_IN_LOGO: BrandLogo = {
  light: builtIn.src ? { src: builtIn.src, width: builtIn.width, height: builtIn.height, uploaded: false } : null,
  dark: builtIn.src && builtIn.srcDark ? { src: builtIn.srcDark, width: builtIn.darkWidth, height: builtIn.darkHeight, uploaded: false } : null,
};

