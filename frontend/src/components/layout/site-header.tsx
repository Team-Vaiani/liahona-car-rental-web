import { content } from "@/content";
import { brandLogo } from "@/api/brand";
import { getSiteContent } from "@/api/site-content-cache";
import { Logo, Navbar, SocialLinks } from "@/components/ui";
import { phoneHref, phoneNumbers } from "@/lib/site-content";
import { AccountMenu } from "@/features/account/components/account-menu";
import { BookCta } from "./book-cta";

/** Public header: wires site content (the logo from Website editor → Branding) into the Navbar from the UI kit. */
export async function SiteHeader() {
  const site = await getSiteContent();
  const t = content.footer.topBar;
  const phone = site.general.phone;
  return (
    <Navbar
      brand={<Logo brand={brandLogo(site.general)} />}
      links={content.nav.public}
      actions={<AccountMenu />}
      primaryAction={<BookCta />}
      utility={
        <>
          <p className="flex items-center gap-3 text-muted">
            <span className="eyebrow text-[0.6875rem] text-price">{t.place}</span>
            <span aria-hidden="true" className="h-3 w-px bg-border-strong" />
            <span>{t.delivery}</span>
          </p>
          <div className="flex items-center gap-4">
            {phone && (
              <p className="text-muted">
                {t.call}{" "}
                {phoneNumbers(phone).map((number, index) => (
                  <span key={number}>
                    {index > 0 && <span aria-hidden="true"> / </span>}
                    <a href={phoneHref(number)} className="font-semibold whitespace-nowrap text-foreground no-underline tabular-nums hover:underline">
                      {number}
                    </a>
                  </span>
                ))}
              </p>
            )}
            <SocialLinks links={content.socials} className="gap-1 [&_a]:size-8 [&_svg]:size-4" />
          </div>
        </>
      }
    />
  );
}
