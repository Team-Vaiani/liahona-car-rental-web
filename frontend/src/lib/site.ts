/** Public site URL, used for canonical links, sitemap and Open Graph. Set in .env.local. */
export const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";

/** Shows the "demo controls" (e.g. force a failed payment). Set NEXT_PUBLIC_SHOW_MOCK_CONTROLS=false to hide them. */
export const SHOW_MOCK_CONTROLS = process.env.NEXT_PUBLIC_SHOW_MOCK_CONTROLS !== "false";

/**
 * The loading screen stays up at least this long (milliseconds) on every refresh, so the road line under the
 * logo has time to run once. Set to 0 to show the screen only while the page loads.
 */
export const SPLASH_MIN_MS = 1200;
