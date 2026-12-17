import { content } from "@/content";
import { requiredAccess } from "@/lib/permissions";

/**
 * The admin sidebar. Each entry shows only for roles that may open the page (src/lib/permissions.ts,
 * the same rules as the admin frame). New admin pages are added here as they are built.
 */
const NAV_ITEMS = [
  { href: "/admin", label: content.admin.nav.dashboard },
  { href: "/admin/customers", label: content.admin.nav.customers },
  { href: "/admin/leads", label: content.admin.nav.leads },
  { href: "/admin/pipeline", label: content.admin.nav.pipeline },
  { href: "/admin/tasks", label: content.admin.nav.tasks },
  { href: "/admin/bookings", label: content.admin.nav.bookings },
  { href: "/admin/reports", label: content.admin.nav.reports },
  { href: "/admin/reviews", label: content.admin.nav.reviews },
  { href: "/admin/emails", label: content.admin.nav.emails },
  { href: "/admin/website", label: content.admin.nav.website },
  // Listed under the Website Editor, set in a step (it keeps its own page and permission).
  { href: "/admin/payment-options", label: content.admin.nav.paymentOptions, sub: true },
  { href: "/admin/users", label: content.admin.nav.users },
] as const;

export const ADMIN_NAV = NAV_ITEMS.map((item) => ({
  ...item,
  sub: "sub" in item ? item.sub : false,
  access: requiredAccess(item.href),
}));
