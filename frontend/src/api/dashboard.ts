import { isWaitingForDocumentCheck } from "@/lib/booking-status";
import { LEAD_STAGES, type BookingStatus, type DocumentStatus, type LeadStage, type TaskStatus } from "@/lib/constants";
import { todayISO, toManilaDate } from "@/lib/dates";
import { requireStaff } from "./auth";
import { fetchAll } from "./client";
import { one } from "./rows";
import { db } from "./supabase";

/** Headline numbers for the dashboard. */
export interface DashboardSummary {
  leads: { open: number; new: number; byStage: Record<LeadStage, number> };
  customers: { total: number; newThisMonth: number };
  /** documentsToCheck: requests whose photos are waiting for staff to approve or reject. */
  bookings: { active: number; pending: number; documentsToCheck: number };
  tasks: { open: number; overdue: number };
}

export async function getDashboardSummary(): Promise<DashboardSummary> {
  await requireStaff();
  const supabase = db();
  const [leadRows, customerRows, bookings, tasks] = await Promise.all([
    fetchAll<{ stage: LeadStage }>((from, to) => supabase.from("leads").select("stage").order("created_at").order("id").range(from, to)),
    fetchAll<{ created_at: string }>((from, to) => supabase.from("customers").select("created_at").order("created_at").order("id").range(from, to)),
    fetchAll<{ status: BookingStatus; documents_status: DocumentStatus | null; payment: { id: string } | { id: string }[] | null }>((from, to) =>
      supabase.from("bookings").select("status, documents_status, payment:payments(id)").order("created_at").order("id").range(from, to),
    ),
    fetchAll<{ status: TaskStatus; due_date: string }>((from, to) => supabase.from("tasks").select("status, due_date").order("created_at").order("id").range(from, to)),
  ]);
  const bookingRows = bookings.map((b) => ({ status: b.status, documentsStatus: b.documents_status, paymentId: one(b.payment)?.id ?? null }));
  const openTasks = tasks.filter((t) => t.status === "open");

  const byStage = Object.fromEntries(
    LEAD_STAGES.map((stage) => [stage, leadRows.filter((l) => l.stage === stage).length]),
  ) as Record<LeadStage, number>;
  const today = todayISO();
  const month = today.slice(0, 7);

  return {
    leads: { open: leadRows.filter((l) => l.stage !== "won" && l.stage !== "lost").length, new: byStage.new, byStage },
    customers: {
      total: customerRows.length,
      newThisMonth: customerRows.filter((c) => toManilaDate(c.created_at).slice(0, 7) === month).length,
    },
    bookings: {
      active: bookingRows.filter((b) => b.status === "active").length,
      pending: bookingRows.filter((b) => b.status === "pending").length,
      documentsToCheck: bookingRows.filter(isWaitingForDocumentCheck).length,
    },
    tasks: { open: openTasks.length, overdue: openTasks.filter((t) => t.due_date < today).length },
  };
}
