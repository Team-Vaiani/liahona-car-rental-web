/** Public site URL, used for canonical links, sitemap, Open Graph and emails (worked out in next.config.ts). */
export const SITE_URL = process.env.SITE_ADDRESS ?? "http://localhost:3000";

/** The demo payment page is on: only when asked for, and never on Vercel (next.config.ts). */
export const SHOW_MOCK_CONTROLS = process.env.ONLINE_PAYMENTS === "demo";

/**
 * Customers can pay on a payment page (PayMongo's, or the demo). When off, they pay by the company's own QR
 * codes (admin Payment Options) and staff confirm it, or are asked to contact us when there is no QR code.
 */
export const ONLINE_PAYMENTS = SHOW_MOCK_CONTROLS || process.env.ONLINE_PAYMENTS === "paymongo";

/**
 * The loading screen stays up at least this long (milliseconds) on every refresh, so the road line under the
 * logo has time to run once. Set to 0 to show the screen only while the page loads.
 */
export const SPLASH_MIN_MS = 1200;
