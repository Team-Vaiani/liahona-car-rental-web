import { defineConfig, devices } from "@playwright/test";

/**
 * End-to-end tests. They run against the PRODUCTION build (like a real visitor would
 * see), on port 3100 so they never clash with `npm run dev` on port 3000, and against the
 * LOCAL Supabase database (`npx supabase start` in backend/; see e2e/README.md).
 *
 *   npm run test:e2e            builds the site, starts it, runs every test
 *   E2E_SKIP_BUILD=1 npm run test:e2e   reuse the last build (faster while writing tests)
 *
 * Every test gets a fresh browser and starts from the demo data (e2e/test.ts resets the database),
 * so the tests run one at a time.
 */
const PORT = 3100;
const baseURL = `http://localhost:${PORT}`;
/** Where the site under test runs (e2e/db.ts refreshes its cached pages after a reset). */
export const E2E_BASE_URL = baseURL;
const start = `npx next start -p ${PORT}`;

/**
 * Emails during the tests go to the local stack's Mailpit (never anywhere real), with test secrets the
 * tests also know (e2e/emails.spec.ts). Values already in the environment win.
 */
export const E2E_EMAIL_ENV = {
  EMAIL_TRANSPORT: process.env.EMAIL_TRANSPORT ?? "mailpit",
  EMAIL_SEND_SECRET: process.env.EMAIL_SEND_SECRET ?? "e2e-email-send-secret",
  // "v1,whsec_" + base64 of "e2e-send-email-hook-secret".
  SEND_EMAIL_HOOK_SECRET: process.env.SEND_EMAIL_HOOK_SECRET ?? "v1,whsec_ZTJlLXNlbmQtZW1haWwtaG9vay1zZWNyZXQ=",
  EMAIL_STAFF_INBOX: process.env.EMAIL_STAFF_INBOX ?? "team@carrental.example",
  EMAIL_FROM: process.env.EMAIL_FROM ?? "Ela's Car Rental <bookings@carrental.example>",
};

export default defineConfig({
  testDir: "./e2e",
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL,
    locale: "en-PH",
    timezoneId: "Asia/Manila",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: process.env.E2E_SKIP_BUILD ? start : `npm run build && ${start}`,
    url: baseURL,
    reuseExistingServer: !process.env.CI,
    env: E2E_EMAIL_ENV,
    timeout: 300_000,
  },
});
