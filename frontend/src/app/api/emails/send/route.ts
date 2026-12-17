import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { sendPendingEmails } from "@/api/email-outbox";
import { adminClient } from "@/api/server";

/**
 * Sends the emails the database queued (src/api/email-outbox.ts). Called by the database itself
 * (pg_net, right after it queues emails, and every minute) and, if set up, by a Vercel Cron Job. Both
 * prove who they are with `Authorization: Bearer <EMAIL_SEND_SECRET>` (Vercel Cron sends CRON_SECRET,
 * so set both to the same value). Each run also queues the payment reminders that are due.
 */
export const dynamic = "force-dynamic";

function authorized(request: NextRequest): boolean {
  const given = Buffer.from(request.headers.get("authorization") ?? "", "utf8");
  return [process.env.EMAIL_SEND_SECRET, process.env.CRON_SECRET].some((secret) => {
    if (!secret) return false;
    const expected = Buffer.from(`Bearer ${secret}`, "utf8");
    return given.length === expected.length && timingSafeEqual(given, expected);
  });
}

async function run(request: NextRequest) {
  if (!authorized(request)) return NextResponse.json({ error: { message: "Unauthorized" } }, { status: 401 });
  const supabase = adminClient();
  const reminders = await supabase.rpc("queue_payment_reminders");
  if (reminders.error) console.error("Could not queue payment reminders", reminders.error);
  const result = await sendPendingEmails(supabase);
  return NextResponse.json(result);
}

export const POST = run;
// Vercel Cron Jobs call with GET.
export const GET = run;
