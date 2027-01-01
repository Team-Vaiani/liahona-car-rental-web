/**
 * Shared helpers for /src/api: the error type screens understand, and the translation of database
 * errors into it.
 */

/** Machine-readable reasons the UI knows how to explain to the visitor. */
export type ApiErrorCode =
  | "price_changed"
  | "not_found"
  | "invalid_credentials"
  | "account_inactive"
  | "forbidden"
  | "has_bookings"
  | "duplicate_email"
  | "duplicate_name"
  | "invalid_transition"
  | "not_payable"
  | "method_unavailable"
  | "payment_overdue"
  | "not_resubmittable"
  | "not_cancellable"
  | "invalid_price"
  | "invalid_input"
  | "last_admin"
  | "self_deactivate"
  | "unknown_booking"
  | "no_account"
  | "invalid_code"
  | "confirm_email"
  | "duplicate_name"
  | "duplicate_slug"
  | "duplicate_tag"
  | "in_use"
  | "has_users"
  | "system_role"
  | "outranked"
  | "missing_permission"
  | "not_refundable"
  | "balance_due"
  | "long_term"
  | "gateway_unavailable"
  | "refund_failed"
  | "refund_uncertain"
  | "email_not_sent"
  | "too_soon"
  | "too_many_requests"
  | "same_password"
  | "weak_password"
  | "not_configured"
  | "unknown";

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status = 500,
    public readonly code: ApiErrorCode = "unknown",
  ) {
    super(message);
    this.name = "ApiError";
  }
}

/**
 * The codes the database itself raises: a broken rule's error MESSAGE is the code and its DETAIL the
 * explanation (see backend/supabase/migrations/…_business_rules.sql).
 */
const DATABASE_CODES: Partial<Record<ApiErrorCode, number>> = {
  price_changed: 409,
  not_found: 404,
  has_bookings: 409,
  invalid_transition: 409,
  balance_due: 409,
  long_term: 409,
  not_payable: 409,
  method_unavailable: 409,
  payment_overdue: 409,
  not_resubmittable: 409,
  not_cancellable: 409,
  invalid_input: 400,
  invalid_price: 400,
  last_admin: 409,
  self_deactivate: 409,
  has_users: 409,
  system_role: 409,
  outranked: 403,
  missing_permission: 403,
  unknown_booking: 404,
  not_refundable: 409,
  too_many_requests: 429,
};

/** The shape of an error from supabase-js (PostgREST and Postgres). */
interface DatabaseError {
  message: string;
  code?: string;
  details?: string | null;
}

/** Turns a database error into an ApiError the screens can explain. */
export function toApiError(error: DatabaseError): ApiError {
  const status = DATABASE_CODES[error.message as ApiErrorCode];
  if (status) return new ApiError(error.details || error.message, status, error.message as ApiErrorCode);
  // 23505 = unique violation: the only unique values staff type in are email addresses.
  if (error.code === "23505") return new ApiError("This email is already used", 409, "duplicate_email");
  // PGRST116 = .single() found no row.
  if (error.code === "PGRST116") return new ApiError("Not found", 404, "not_found");
  // 42501 = permission denied (row-level security, or not signed in).
  if (error.code === "42501") return new ApiError("You are not allowed to do this", 403, "forbidden");
  return new ApiError(error.message, 500, "unknown");
}

/** Whether signing in failed because of the email or password, not the connection, the server or a rate limit. */
export function isWrongPassword(error: { status?: number } | null): boolean {
  return !error || (error.status !== undefined && error.status >= 400 && error.status < 500 && error.status !== 429);
}

/** Unwraps a supabase-js result: the data, or the error as an ApiError. */
export function unwrap<T>(result: { data: T; error: DatabaseError | null }): NonNullable<T> {
  if (result.error) throw toApiError(result.error);
  if (result.data === null || result.data === undefined) throw new ApiError("Not found", 404, "not_found");
  return result.data as NonNullable<T>;
}

/** Like unwrap, for writes whose result is not needed. */
export function check(result: { error: DatabaseError | null }): void {
  if (result.error) throw toApiError(result.error);
}

/** How many rows Supabase returns at most for one request. */
const PAGE_SIZE = 1000;

/**
 * Every row of a list. Supabase cuts a plain select off at 1,000 rows without an error, so this asks for
 * page after page. The query must have a fixed order (end it with .order("id")).
 */
export async function fetchAll<T>(
  page: (from: number, to: number) => PromiseLike<{ data: unknown; error: DatabaseError | null }>,
): Promise<T[]> {
  const rows: T[] = [];
  for (;;) {
    const next = unwrap(await page(rows.length, rows.length + PAGE_SIZE - 1)) as T[];
    rows.push(...next);
    if (next.length < PAGE_SIZE) return rows;
  }
}
