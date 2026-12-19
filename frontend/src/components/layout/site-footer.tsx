import { brandLogo } from "@/api/brand";
import { getSiteContent } from "@/api/site-content-cache";
import { RichText } from "@/components/sections/rich-text";
import { content } from "@/content";
import { Footer, Logo, SocialLinks } from "@/components/ui";

/** Public footer: wires site content (the logo, phone number and tagline from the Website editor) into the Footer from the UI kit. */
export async function SiteFooter() {
  const site = await getSiteContent();
  return (
    <Footer
      brand={<Logo brand={brandLogo(site.general)} />}
      description={<RichText html={site.general.tagline} className="gap-2" />}
      phone={{ label: content.footer.phoneLabel, number: site.general.phone }}
      email={{ label: content.footer.emailLabel, address: content.site.email }}
      columns={content.footer.columns}
      socials={<SocialLinks links={content.socials} />}
      socialsTitle={content.footer.socialsTitle}
      legal={content.footer.legal}
      credit={content.footer.credit}
      // The logo's navy closes every page (the .ink scope remaps the footer's colours).
      className="ink border-t-0"
    />
  );
}
