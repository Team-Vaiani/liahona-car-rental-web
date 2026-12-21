import { SiteFooter } from "@/components/layout/site-footer";
import { SiteHeader } from "@/components/layout/site-header";
import { SiteSplash } from "@/components/layout/site-splash";

/**
 * The public pages are built ahead and served from Vercel's cache, but they read the vehicles, reviews and website
 * text from Supabase. Rebuild each one in the background at most once a minute when it is visited, so a change made
 * in the database (a migration, the SQL editor, or anything else outside the Website editor, which refreshes the
 * pages at once) shows on the live site within a minute, without a new Vercel deployment.
 */
export const revalidate = 60;

export default function PublicLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col">
      <SiteSplash />
      <SiteHeader />
      <main id="main-content" className="flex-1">
        {children}
      </main>
      <SiteFooter />
    </div>
  );
}
