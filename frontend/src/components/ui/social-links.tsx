import { cn } from "@/lib/cn";
import { content } from "@/content";
import { SocialIcon } from "./social-icon";
import { ViberLink } from "./viber-link";

const linkClass =
  "flex size-11 items-center justify-center rounded-full border text-on-brand transition-opacity duration-(--duration-fast) hover:opacity-85 focus-visible:opacity-85";

/** Each network's own brand color, always shown. Unknown networks fall back to our primary blue. TikTok's black
 * keeps the usual border in dark mode so the circle stays visible on the dark footer. */
const brandColor: Record<string, string> = {
  Facebook: "border-facebook bg-facebook",
  Instagram: "border-instagram bg-instagram",
  TikTok: "border-tiktok bg-tiktok dark:border-border",
  Viber: "border-viber bg-viber",
  WhatsApp: "border-whatsapp bg-whatsapp",
};
const defaultColor = "border-primary bg-primary";

export interface SocialLink {
  label: string;
  href: string;
}

/** Row of social media logo buttons. Web links open in a new tab; app links (e.g. viber://) open the app directly. */
export function SocialLinks({ links, className }: { links: readonly SocialLink[]; className?: string }) {
  return (
    <ul className={cn("flex flex-wrap items-center gap-3", className)}>
      {links.map((link) => {
        const isWeb = link.href.startsWith("http");
        const linkClasses = cn(linkClass, brandColor[link.label] ?? defaultColor);
        if (link.href.startsWith("viber:")) {
          return (
            <li key={link.label}>
              <ViberLink label={link.label} href={link.href} className={linkClasses}>
                <SocialIcon name={link.label} />
                <span className="sr-only">{link.label}</span>
              </ViberLink>
            </li>
          );
        }
        return (
          <li key={link.label}>
            <a
              href={link.href}
              target={isWeb ? "_blank" : undefined}
              rel={isWeb ? "noopener noreferrer" : undefined}
              className={linkClasses}
              title={link.label}
            >
              <SocialIcon name={link.label} />
              <span className="sr-only">
                {link.label}
                {isWeb && ` (${content.ui.opensInNewTab})`}
              </span>
            </a>
          </li>
        );
      })}
    </ul>
  );
}
