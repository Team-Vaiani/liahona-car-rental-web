"use client";

import { useEffect } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { AdminShell, Button, EmptyState, Logo, Skeleton } from "@/components/ui";
import { content } from "@/content";
import { useAuth } from "@/features/auth/hooks/use-auth";
import { useLogout } from "@/features/auth/hooks/use-logout";
import { ADMIN_NAV } from "@/features/admin/nav";
import type { BrandLogo } from "@/lib/brand";
import { canOpenPath, hasAccess } from "@/lib/permissions";

const t = content.admin;

/**
 * Frame around every signed-in admin page. proxy.ts already blocks visitors who are not signed in and
 * pages the role does not include; this also handles a session that runs out (or a role that changes)
 * while the page is open. The sidebar only lists the pages the role includes.
 */
export function AdminFrame({ children, logo }: { children: React.ReactNode; logo: BrandLogo }) {
  const router = useRouter();
  const pathname = usePathname();
  const { session, isLoading } = useAuth();
  const { logout, isLoggingOut } = useLogout();

  useEffect(() => {
    if (!isLoading && !session) router.replace("/admin/login");
  }, [isLoading, session, router]);

  if (!session) {
    return (
      <main id="main-content" className="flex flex-col gap-4 p-gutter" role="status" aria-label={t.frame.loading}>
        <Skeleton className="h-10 w-1/3" />
        <Skeleton className="h-40" />
      </main>
    );
  }

  return (
    <AdminShell
      brand={
        <>
          <Logo href="/admin" brand={logo} />
          <span className="sr-only">{t.frame.brand}</span>
        </>
      }
      nav={ADMIN_NAV.filter((item) => hasAccess(session, item.access))}
      labels={{
        navigation: t.nav.label,
        openMenu: t.frame.openMenu,
        closeMenu: t.frame.closeMenu,
        signedInAs: t.frame.signedInAs,
        logout: isLoggingOut ? t.frame.loggingOut : t.frame.logout,
        viewSite: t.nav.viewSite,
        account: t.account.navLabel,
      }}
      accountHref="/admin/account"
      user={{ name: session.name, caption: session.roleName ?? t.frame.brand }}
      onLogout={logout}
      logoutBusy={isLoggingOut}
    >
      {canOpenPath(session, pathname) ? children : <NoAccess />}
    </AdminShell>
  );
}

/** Shown instead of a page the signed-in person's role does not include. */
function NoAccess() {
  return (
    <EmptyState
      headingAs="h1"
      title={t.forbidden.title}
      description={t.forbidden.description}
      action={
        <Button asChild>
          <Link href="/admin">{t.forbidden.action}</Link>
        </Button>
      }
    />
  );
}
