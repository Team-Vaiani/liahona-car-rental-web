import { brandLogo } from "@/api/brand";
import { getSiteContent } from "@/api/site-content-cache";
import { AdminFrame } from "@/components/layout/admin-frame";

export default async function PanelLayout({ children }: { children: React.ReactNode }) {
  const site = await getSiteContent();
  return <AdminFrame logo={brandLogo(site.general)}>{children}</AdminFrame>;
}
