import Image from "next/image";
import Link from "next/link";
import { cn } from "@/lib/cn";
import { logo } from "@/assets/config";
import { BUILT_IN_LOGO, type BrandLogo } from "@/lib/brand";

const imageClass = "h-10 w-auto";

/**
 * Site logo: the one set on Website editor → Branding (`brand`, from brandLogo in api/brand.ts), or the built-in
 * files from assets/config.ts; a plain-text wordmark if there is none. Can use a second file in dark mode, which is
 * fitted into the light file's box so the header never shifts when the theme changes, even if the two files have
 * slightly different shapes. Uploaded files are shown exactly as supplied.
 */
export function Logo({ href = "/", className, brand = BUILT_IN_LOGO }: { href?: string; className?: string; brand?: BrandLogo }) {
  const { light, dark } = brand;

  return (
    <Link
      href={href}
      className={cn(
        "relative inline-flex items-center py-2 font-heading text-xl font-bold tracking-tight text-foreground no-underline",
        className,
      )}
    >
      {light ? (
        <>
          <Image
            src={light.src}
            alt={logo.alt}
            width={light.width}
            height={light.height}
            unoptimized={light.uploaded}
            className={cn(imageClass, dark && "dark:invisible")}
            loading="eager"
          />
          {dark && (
            // Hidden with CSS (visibility: hidden), so screen readers only ever meet one logo.
            <Image
              src={dark.src}
              alt={logo.alt}
              width={dark.width}
              height={dark.height}
              unoptimized={dark.uploaded}
              className="invisible absolute top-2 left-0 h-10 w-full object-contain object-left dark:visible"
              loading="eager"
            />
          )}
        </>
      ) : (
        logo.wordmark
      )}
    </Link>
  );
}
