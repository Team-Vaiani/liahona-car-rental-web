import { requireStaff } from "./auth";
import { unwrap } from "./client";
import { one } from "./rows";
import { db } from "./supabase";

/** The emails the website has sent or is about to send (the database's outbox), for Admin > Emails. */
export interface SentEmail {
  id: string;
  /** Which email (e.g. "booking_confirmed"); its name is in content.admin.emails.log.events. */
  event: string;
  createdAt: string;
  status: "sent" | "waiting" | "failed" | "skipped";
  attempts: number;
  error: string | null;
  /** The booking reference, or the name of the person who sent the contact form. */
  about: string;
  /** The admin page of that booking or lead. */
  href: string | null;
}

interface OutboxRow {
  id: string;
  event: string;
  created_at: string;
  sent_at: string | null;
  attempts: number;
  provider_id: string | null;
  last_error: string | null;
  booking_id: string | null;
  lead_id: string | null;
  booking: { reference: string } | { reference: string }[] | null;
  lead: { name: string } | { name: string }[] | null;
}

export async function listSentEmails(limit = 50): Promise<SentEmail[]> {
  await requireStaff();
  const rows = unwrap(
    await db()
      .from("email_outbox")
      .select("id, event, created_at, sent_at, attempts, provider_id, last_error, booking_id, lead_id, booking:bookings(reference), lead:leads(name)")
      .order("created_at", { ascending: false })
      .limit(limit),
  ) as OutboxRow[];
  return rows.map((row) => ({
    id: row.id,
    event: row.event,
    createdAt: row.created_at,
    status: row.sent_at
      ? row.provider_id?.startsWith("skipped")
        ? "skipped"
        : "sent"
      : row.last_error
        ? "failed"
        : "waiting",
    attempts: row.attempts,
    error: row.last_error,
    about: one(row.booking)?.reference ?? one(row.lead)?.name ?? "",
    href: row.booking_id ? `/admin/bookings/${row.booking_id}` : row.lead_id ? `/admin/leads/${row.lead_id}` : null,
  }));
}
