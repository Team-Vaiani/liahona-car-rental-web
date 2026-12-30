import type { NextConfig } from "next";

const isLocal = (address: string) => /^https?:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/.test(address);

/** Built on Vercel, for the live site or a preview. Both use the live database. */
const onVercel = Boolean(process.env.VERCEL || process.env.VERCEL_ENV);

/**
 * The site's address: NEXT_PUBLIC_SITE_URL, or on Vercel the production address (which becomes the custom domain
 * once there is one). A localhost address left in Vercel's settings is ignored.
 */
function siteAddress(): string {
  const set = process.env.NEXT_PUBLIC_SITE_URL?.trim().replace(/\/+$/, "") ?? "";
  if (set && !(onVercel && isLocal(set))) return set;
  const production = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  return production ? `https://${production}` : "http://localhost:3000";
}

/**
 * How online payments work in this build: "paymongo", "demo" (the pretend payment page) or "off" (customers pay by
 * the company's QR codes). The demo must be asked for and never runs on Vercel: with it, anyone could mark a real
 * booking as paid without paying.
 */
function onlinePayments(): "paymongo" | "demo" | "off" {
  if (process.env.PAYMENT_GATEWAY === "paymongo") return "paymongo";
  return process.env.NEXT_PUBLIC_SHOW_MOCK_CONTROLS === "true" && !onVercel ? "demo" : "off";
}

const nextConfig: NextConfig = {
  // Worked out once, when the site is built (read in src/lib/site.ts).
  env: { SITE_ADDRESS: siteAddress(), ONLINE_PAYMENTS: onlinePayments() },
  images: {
    // 90 is for the full-width hero backdrops, where 75 shows visible blocking in skies and water.
    qualities: [75, 90],
  },
};

export default nextConfig;
