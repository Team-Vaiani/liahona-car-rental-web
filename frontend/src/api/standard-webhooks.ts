import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * SERVER ONLY. Checks a call signed the Standard Webhooks way (https://www.standardwebhooks.com), as
 * Supabase's Send Email Hook signs them: headers "webhook-id", "webhook-timestamp" and
 * "webhook-signature" ("v1,<base64 HMAC-SHA256 of id.timestamp.body>"), with a "v1,whsec_<base64>" secret.
 */

/** How old a signed call may be. */
const TOLERANCE_SECONDS = 5 * 60;

/** Checks the Standard Webhooks signature ("webhook-id", "webhook-timestamp", "webhook-signature"). */
export function verifyHook(body: string, headers: Headers, secret: string, now = Date.now()): boolean {
  const id = headers.get("webhook-id");
  const timestamp = headers.get("webhook-timestamp");
  const signatures = headers.get("webhook-signature");
  if (!id || !timestamp || !signatures) return false;
  if (Math.abs(now / 1000 - Number(timestamp)) > TOLERANCE_SECONDS) return false;
  const key = Buffer.from(secret.replace(/^v1,/, "").replace(/^whsec_/, ""), "base64");
  const expected = Buffer.from(createHmac("sha256", key).update(`${id}.${timestamp}.${body}`).digest("base64"));
  return signatures.split(" ").some((entry) => {
    const [version, signature] = entry.split(",");
    const given = Buffer.from(signature ?? "");
    return version === "v1" && given.length === expected.length && timingSafeEqual(given, expected);
  });
}

