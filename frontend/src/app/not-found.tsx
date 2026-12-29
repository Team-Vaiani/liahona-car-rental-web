import { SiteFooter } from "@/components/layout/site-footer";
import { SiteHeader } from "@/components/layout/site-header";
import { PageNotFound } from "@/components/sections/page-not-found";

/** For addresses that match no page. Inside the public site, (public)/not-found.tsx is used, which has the header already. */
export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader />
      <main id="main-content" className="flex-1">
        <PageNotFound />
      </main>
      <SiteFooter />
    </div>
  );
}
