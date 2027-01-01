import type { SupabaseClient } from "@supabase/supabase-js";
import { PAYMENT_METHODS, type PaymentMethod } from "@/lib/constants";
import { paymentMethodName } from "@/lib/payment-options";
import type { PaymentOption } from "@/types";
import { requireStaff } from "./auth";
import { ApiError, toApiError, unwrap } from "./client";
import { db, PAYMENT_QR_BUCKET } from "./supabase";

/**
 * Payment options: which payment methods the pay page offers, and the company's own QR code for the
 * methods paid by hand (backend/supabase/migrations/…_payment_options.sql), with the QR codes the company
 * added itself (…_own_qr_codes.sql). Everyone may read them; the admin Payment options page changes them.
 */

/** The QR code picture: the formats the bucket accepts, and its size limit. */
export const QR_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export const MAX_QR_IMAGE_BYTES = 5 * 1024 * 1024;
export const MAX_INSTRUCTIONS_LENGTH = 500;
export const MAX_QR_NAME_LENGTH = 40;

/** What the built-in methods (payment_options) and the company's own QR codes (own_qr_codes) have in common. */
interface OptionRow {
  enabled: boolean;
  qr_image_path: string | null;
  instructions: string;
}
type PaymentOptionRow = OptionRow & { method: PaymentMethod };
type OwnQrCodeRow = OptionRow & { id: string; name: string };

/** Which option a change is for. */
export type OptionRef = Pick<PaymentOption, "key" | "method">;

const SELECT = "method, enabled, qr_image_path, instructions";
const OWN_SELECT = "id, name, enabled, qr_image_path, instructions";

/** A picture added by SQL is kept in the row itself, as a data URL: SQL cannot put files in the bucket. */
const isInlinePicture = (path: string) => path.startsWith("data:image/");

const isOwn = (option: OptionRef) => option.method === "other";

function toPaymentOption(supabase: SupabaseClient, row: PaymentOptionRow | OwnQrCodeRow): PaymentOption {
  return {
    ...("id" in row
      ? { key: row.id, method: "other" as const, name: row.name }
      : { key: row.method, method: row.method, name: paymentMethodName(row.method) }),
    enabled: row.enabled,
    qrImageUrl:
      row.qr_image_path && !isInlinePicture(row.qr_image_path)
        ? supabase.storage.from(PAYMENT_QR_BUCKET).getPublicUrl(row.qr_image_path).data.publicUrl
        : row.qr_image_path,
    instructions: row.instructions,
  };
}

/** PostgREST's and Postgres' codes for a table that does not exist: …_own_qr_codes.sql is not applied yet. */
const NO_TABLE = ["PGRST205", "42P01"];

/**
 * Every payment method, in the order the pay page lists them, then the company's own QR codes, oldest first.
 * `supabase` is the browser's client by default; the payment server passes its own.
 */
export async function listPaymentOptions(supabase: SupabaseClient = db()): Promise<PaymentOption[]> {
  const [builtIn, own] = await Promise.all([
    supabase.from("payment_options").select(SELECT),
    supabase.from("own_qr_codes").select(OWN_SELECT).order("created_at").order("id"),
  ]);
  const rows = unwrap(builtIn) as PaymentOptionRow[];
  const ownRows = own.error && NO_TABLE.includes(own.error.code) ? [] : (unwrap(own) as OwnQrCodeRow[]);
  const byMethod = new Map(rows.map((row) => [row.method, row]));
  return [...PAYMENT_METHODS.flatMap((method) => byMethod.get(method) ?? []), ...ownRows].map((row) =>
    toPaymentOption(supabase, row),
  );
}

async function saveOption(option: OptionRef, changes: Partial<OptionRow & { name: string }>) {
  const { data, error } = isOwn(option)
    ? await db().from("own_qr_codes").update(changes).eq("id", option.key).select(OWN_SELECT).maybeSingle()
    : await db().from("payment_options").update(changes).eq("method", option.key).select(SELECT).maybeSingle();
  if (error) throw toSaveError(error);
  // Row-level security hides the row from a role without the Payment options page.
  if (!data) throw new ApiError("You are not allowed to do this", 403, "forbidden");
  return toPaymentOption(db(), data as PaymentOptionRow | OwnQrCodeRow);
}

/** The only unique value here is the name of an own QR code. */
const toSaveError = (error: Parameters<typeof toApiError>[0]) =>
  error.code === "23505" ? new ApiError("This name is already used", 409, "duplicate_name") : toApiError(error);

/** Switches a method on or off on the pay page. Bookings already paid with it are not affected. */
export async function setPaymentOptionEnabled(option: OptionRef, enabled: boolean): Promise<PaymentOption> {
  await requireStaff();
  return saveOption(option, { enabled });
}

/** The text shown with the QR code, e.g. the account name and number. */
export async function setPaymentInstructions(option: OptionRef, instructions: string): Promise<PaymentOption> {
  await requireStaff();
  const text = instructions.trim();
  if (text.length > MAX_INSTRUCTIONS_LENGTH) throw new ApiError("The instructions are too long", 400, "invalid_input");
  return saveOption(option, { instructions: text });
}

async function currentQrPath(option: OptionRef): Promise<string | null> {
  const { data, error } = isOwn(option)
    ? await db().from("own_qr_codes").select("qr_image_path").eq("id", option.key).maybeSingle()
    : await db().from("payment_options").select("qr_image_path").eq("method", option.key).maybeSingle();
  if (error) throw toApiError(error);
  return (data as Pick<OptionRow, "qr_image_path"> | null)?.qr_image_path ?? null;
}

/** Removes an old picture. Best effort: a leftover file only takes up space. */
async function deleteQrFile(path: string | null) {
  if (!path || isInlinePicture(path)) return;
  const { error } = await db().storage.from(PAYMENT_QR_BUCKET).remove([path]);
  if (error) console.warn("Could not delete the old QR code picture", { path, error });
}

const EXTENSIONS: Record<(typeof QR_IMAGE_TYPES)[number], string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

/** Stores a picture of a QR code and returns its path. It is not compressed, so the code stays sharp enough to scan. */
async function uploadQrFile(folder: string, file: File): Promise<string> {
  const type = QR_IMAGE_TYPES.find((allowed) => allowed === file.type);
  if (!type || file.size > MAX_QR_IMAGE_BYTES) throw new ApiError("Use a JPG, PNG or WebP picture up to 5 MB", 400, "invalid_input");
  // A new name each time, so browsers never show a cached old code.
  const path = `${folder}/${crypto.randomUUID()}.${EXTENSIONS[type]}`;
  const { error } = await db().storage.from(PAYMENT_QR_BUCKET).upload(path, file, { contentType: type, upsert: false });
  if (error) throw new ApiError(`Could not upload the QR code: ${error.message}`, 500, "unknown");
  return path;
}

/**
 * Uploads (or replaces) the picture of the company's QR code for a method. From then on, customers who
 * choose the method see it and pay by scanning it.
 */
export async function uploadPaymentQr(option: OptionRef, file: File): Promise<PaymentOption> {
  await requireStaff();
  if (option.method === "pay_at_pickup") throw new ApiError("Pay at pick-up has no QR code", 400, "invalid_input");
  const previous = await currentQrPath(option);
  const path = await uploadQrFile(option.method, file);
  try {
    const saved = await saveOption(option, { qr_image_path: path });
    await deleteQrFile(previous);
    return saved;
  } catch (saveError) {
    await deleteQrFile(path);
    throw saveError;
  }
}

/** Removes the QR code: the method is paid online again (through the payment gateway). */
export async function removePaymentQr(option: OptionRef): Promise<PaymentOption> {
  await requireStaff();
  const previous = await currentQrPath(option);
  const saved = await saveOption(option, { qr_image_path: null });
  await deleteQrFile(previous);
  return saved;
}

/** Adds a QR code of the company's own, e.g. for a bank. Customers see it right away. */
export async function addOwnQrCode({ name, file, instructions }: { name: string; file: File; instructions: string }): Promise<PaymentOption> {
  await requireStaff();
  const path = await uploadQrFile("other", file);
  const { data, error } = await db()
    .from("own_qr_codes")
    .insert({ name: name.trim(), qr_image_path: path, instructions: instructions.trim() })
    .select(OWN_SELECT)
    .single();
  if (error) {
    await deleteQrFile(path);
    throw toSaveError(error);
  }
  return toPaymentOption(db(), data as OwnQrCodeRow);
}

/** Payments already made keep the name they were paid with. */
export async function renameOwnQrCode(option: OptionRef, name: string): Promise<PaymentOption> {
  await requireStaff();
  return saveOption(option, { name: name.trim() });
}

/** Deletes one of the company's own QR codes. Bookings already paid with it are not affected. */
export async function deleteOwnQrCode(option: OptionRef): Promise<void> {
  await requireStaff();
  const { data, error } = await db().from("own_qr_codes").delete().eq("id", option.key).select("qr_image_path").maybeSingle();
  if (error) throw toApiError(error);
  if (!data) throw new ApiError("You are not allowed to do this", 403, "forbidden");
  await deleteQrFile((data as Pick<OptionRow, "qr_image_path">).qr_image_path);
}
