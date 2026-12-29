import type { NextConfig } from "next";

/** Built on Vercel, for the live site or a preview. Both use the live database. */
const onVercel = Boolean(process.env.VERCEL || process.env.VERCEL_ENV);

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
  env: { ONLINE_PAYMENTS: onlinePayments() },
  images: {
    // 90 is for the full-width hero backdrops, where 75 shows visible blocking in skies and water.
    qualities: [75, 90],
  },
};

export default nextConfig;
