import { content } from "@/content";
import { brandLogo } from "@/api/brand";
import { getSiteContent } from "@/api/site-content-cache";
import { Logo, Navbar } from "@/components/ui";
import { AccountMenu } from "@/features/account/components/account-menu";
import { BookCta } from "./book-cta";

/** Public header: wires site content (the logo from Website editor → Branding) into the Navbar from the UI kit. */
export async function SiteHeader() {
  const site = await getSiteContent();
  return (
    <Navbar
      brand={<Logo brand={brandLogo(site.general)} />}
      links={content.nav.public}
      actions={<AccountMenu />}
      primaryAction={<BookCta />}
    />
  );
}
