import { buildReport, isValidRange, type ReportData, type ReportRange } from "@/lib/reports";
import { requireStaff } from "./auth";
import { ApiError, fetchAll } from "./client";
import { toBooking, toCustomer, toLead, toPayment, type BookingRow, type CustomerRow, type LeadRow, type PaymentRow } from "./rows";
import { db } from "./supabase";

/**
 * Numbers for the Reports screen. The rows are loaded and counted here with the same rules as before
 * (src/lib/reports.ts); with many years of data, move the counting into a database view.
 */
export async function getReport(range: ReportRange): Promise<ReportData> {
  await requireStaff();
  if (!isValidRange(range)) throw new ApiError("Invalid date range", 400, "unknown");
  const supabase = db();
  const [leads, customers, bookings, payments] = await Promise.all([
    fetchAll<LeadRow>((from, to) => supabase.from("leads").select("*").order("created_at").order("id").range(from, to)),
    fetchAll<CustomerRow>((from, to) => supabase.from("customers").select("*").order("created_at").order("id").range(from, to)),
    fetchAll<BookingRow>((from, to) => supabase.from("bookings").select("*").order("created_at").order("id").range(from, to)),
    // Only for what was kept from cancelled bookings.
    fetchAll<PaymentRow>((from, to) =>
      supabase.from("payments").select("*, bookings!inner(status)").eq("bookings.status", "cancelled").order("created_at").order("id").range(from, to),
    ),
  ]);
  return buildReport(
    {
      leads: leads.map(toLead),
      customers: customers.map(toCustomer),
      bookings: bookings.map((row) => toBooking(row, null)),
      payments: payments.map(toPayment),
    },
    range,
  );
}
