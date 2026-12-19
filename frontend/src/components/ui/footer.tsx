import type { ReactNode } from "react";
import Link from "next/link";
import { cn } from "@/lib/cn";
import { phoneHref, phoneNumbers } from "@/lib/site-content";
import { Container } from "./layout";

export interface FooterColumn {
  title: string;
  links: readonly { label: string; href: string }[];
}

export type FooterVariant = "default" | "inverted";

const variants: Record<FooterVariant, string> = {
  default: "border-t border-border bg-surface text-foreground",
  inverted: "bg-primary text-primary-foreground",
};

export interface FooterProps {
  brand: ReactNode;
  /** A short line (or formatted text) under the brand. */
  description?: ReactNode;
  /** Phone number, shown large as a tap-to-call link: the first thing in the footer. */
  phone?: { label: string; number: string };
  /** An email address, shown under the phone as a mailto: link. */
  email?: { label: string; address: string };
  columns: readonly FooterColumn[];
  /** Social links block, already rendered (e.g. <SocialLinks />). Sits under the phone number. */
  socials?: ReactNode;
  socialsTitle?: string;
  legal?: string;
  /** Optional credit shown on the right of the bottom strip (on phones, under the legal line). */
  credit?: string;
  variant?: FooterVariant;
  className?: string;
}

/** Public site footer: phone and brand first, then two compact link groups, then the legal strip. */
export function Footer({
  brand,
  description,
  phone,
  email,
  columns,
  socials,
  socialsTitle,
  legal,
  credit,
  variant = "default",
  className,
}: FooterProps) {
  return (
    <footer className={cn(variants[variant], className)}>
      <Container className="grid gap-10 py-section md:grid-cols-12 md:gap-8">
        <div className="flex flex-col gap-5 md:col-span-6 lg:col-span-5">
          {phone && (
            <p className="flex flex-col gap-1">
              <span className="text-sm text-muted">{phone.label}</span>
              {/* Several numbers ("0907 … / 0961 …") each get their own tap-to-call link, one per line. */}
              {phoneNumbers(phone.number).map((number) => (
                <a
                  key={number}
                  href={phoneHref(number)}
                  className="font-heading text-3xl font-bold tracking-tight text-foreground no-underline tabular-nums underline-offset-4 hover:underline"
                >
                  {number}
                </a>
              ))}
            </p>
          )}
          {email && (
            <p className="flex flex-col gap-1">
              <span className="text-sm text-muted">{email.label}</span>
              <a href={`mailto:${email.address}`} className="break-all text-foreground underline-offset-4 hover:underline">
                {email.address}
              </a>
            </p>
          )}
          <div className="flex flex-col gap-2">
            {brand}
            {description && <div className="max-w-sm text-sm text-muted">{description}</div>}
          </div>
          {socials && (
            <div className="flex flex-col gap-3 text-sm">
              {socialsTitle && <h2 className="font-body text-sm font-semibold tracking-normal">{socialsTitle}</h2>}
              {socials}
            </div>
          )}
        </div>

        {columns.map((column, index) => (
          <nav
            key={column.title}
            aria-label={column.title}
            className={cn("md:col-span-3 lg:col-span-2", index === 0 && "lg:col-start-9")}
          >
            <h2 className="mb-3 font-body text-sm font-semibold tracking-normal">{column.title}</h2>
            <ul className="flex flex-col gap-2">
              {column.links.map((link) => (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    className="text-sm text-muted no-underline underline-offset-4 transition-colors duration-(--duration-fast) hover:text-foreground hover:underline"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        ))}
      </Container>
      {(legal || credit) && (
        <div className="border-t border-border">
          <Container className="flex flex-col gap-1 py-4 text-sm text-muted md:flex-row md:items-center md:justify-between">
            {legal && <p>{legal}</p>}
            {credit && <p>{credit}</p>}
          </Container>
        </div>
      )}
    </footer>
  );
}
