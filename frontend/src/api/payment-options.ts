import type { SupabaseClient } from "@supabase/supabase-js";
import { PAYMENT_METHODS, type PaymentMethod } from "@/lib/constants";
import type { PaymentOption } from "@/types";
import { requireStaff } from "./auth";
import { ApiError, toApiError, unwrap } from "./client";
import { db, PAYMENT_QR_BUCKET } from "./supabase";

/**
 * Payment options: which payment methods the pay page offers, and the company's own QR code for the
 * methods paid by hand (backend/supabase/migrations/…_payment_options.sql). Everyone may read them; the
 * admin Payment options page changes them.
 */

/** The QR code picture: the formats the bucket accepts, and its size limit. */
export const QR_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export const MAX_QR_IMAGE_BYTES = 5 * 1024 * 1024;
export const MAX_INSTRUCTIONS_LENGTH = 500;

interface PaymentOptionRow {
  method: PaymentMethod;
  enabled: boolean;
  qr_image_path: string | null;
  instructions: string;
}

const SELECT = "method, enabled, qr_image_path, instructions";

function toPaymentOption(supabase: SupabaseClient, row: PaymentOptionRow): PaymentOption {
  return {
    method: row.method,
    enabled: row.enabled,
    qrImageUrl: row.qr_image_path
      ? supabase.storage.from(PAYMENT_QR_BUCKET).getPublicUrl(row.qr_image_path).data.publicUrl
      : null,
    instructions: row.instructions,
  };
}

/**
 * Every payment method, in the order the pay page lists them. `supabase` is the browser's client by
 * default; the payment server passes its own.
 */
export async function listPaymentOptions(supabase: SupabaseClient = db()): Promise<PaymentOption[]> {
  const rows = unwrap(await supabase.from("payment_options").select(SELECT)) as PaymentOptionRow[];
  const byMethod = new Map(rows.map((row) => [row.method, row]));
  return PAYMENT_METHODS.flatMap((method) => {
    const row = byMethod.get(method);
    return row ? [toPaymentOption(supabase, row)] : [];
  });
}

async function saveOption(method: PaymentMethod, changes: Partial<Omit<PaymentOptionRow, "method">>) {
  const { data, error } = await db().from("payment_options").update(changes).eq("method", method).select(SELECT).maybeSingle();
  if (error) throw toApiError(error);
  // Row-level security hides the row from a role without the Payment options page.
  if (!data) throw new ApiError("You are not allowed to do this", 403, "forbidden");
  return toPaymentOption(db(), data as PaymentOptionRow);
}

/** Switches a method on or off on the pay page. Bookings already paid with it are not affected. */
export async function setPaymentOptionEnabled(method: PaymentMethod, enabled: boolean): Promise<PaymentOption> {
  await requireStaff();
  return saveOption(method, { enabled });
}

/** The text shown with the QR code, e.g. the account name and number. */
export async function setPaymentInstructions(method: PaymentMethod, instructions: string): Promise<PaymentOption> {
  await requireStaff();
  const text = instructions.trim();
  if (text.length > MAX_INSTRUCTIONS_LENGTH) throw new ApiError("The instructions are too long", 400, "invalid_input");
  return saveOption(method, { instructions: text });
}

async function currentQrPath(method: PaymentMethod): Promise<string | null> {
  const { data, error } = await db().from("payment_options").select("qr_image_path").eq("method", method).maybeSingle();
  if (error) throw toApiError(error);
  return (data as Pick<PaymentOptionRow, "qr_image_path"> | null)?.qr_image_path ?? null;
}

/** Removes an old picture. Best effort: a leftover file only takes up space. */
async function deleteQrFile(path: string | null) {
  if (!path) return;
  const { error } = await db().storage.from(PAYMENT_QR_BUCKET).remove([path]);
  if (error) console.warn("Could not delete the old QR code picture", { path, error });
}

const EXTENSIONS: Record<(typeof QR_IMAGE_TYPES)[number], string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

/**
 * Uploads (or replaces) the picture of the company's QR code for a method. From then on, customers who
 * choose the method see it and pay by scanning it. The file is stored as it is (not compressed), so the
 * code stays sharp enough to scan.
 */
export async function uploadPaymentQr(method: PaymentMethod, file: File): Promise<PaymentOption> {
  await requireStaff();
  if (method === "pay_at_pickup") throw new ApiError("Pay at pick-up has no QR code", 400, "invalid_input");
  const type = QR_IMAGE_TYPES.find((allowed) => allowed === file.type);
  if (!type || file.size > MAX_QR_IMAGE_BYTES) throw new ApiError("Use a JPG, PNG or WebP picture up to 5 MB", 400, "invalid_input");

  const previous = await currentQrPath(method);
  // A new name each time, so browsers never show a cached old code.
  const path = `${method}/${crypto.randomUUID()}.${EXTENSIONS[type]}`;
  const { error } = await db().storage.from(PAYMENT_QR_BUCKET).upload(path, file, { contentType: type, upsert: false });
  if (error) throw new ApiError(`Could not upload the QR code: ${error.message}`, 500, "unknown");

  try {
    const option = await saveOption(method, { qr_image_path: path });
    await deleteQrFile(previous);
    return option;
  } catch (saveError) {
    await deleteQrFile(path);
    throw saveError;
  }
}

/** Removes the QR code: the method is paid online again (through the payment gateway). */
export async function removePaymentQr(method: PaymentMethod): Promise<PaymentOption> {
  await requireStaff();
  const previous = await currentQrPath(method);
  const option = await saveOption(method, { qr_image_path: null });
  await deleteQrFile(previous);
  return option;
}
