import QRCode from "qrcode";
import { expect, test, type Page } from "./test";
import { content } from "../src/content";
import { formatCurrency } from "../src/lib/currency";
import { addApprovedBooking, loginAs, openOwnBooking, uploadPaymentProof, visit } from "./helpers";
import { runSql } from "./db";

const t = content.admin.paymentOptions;
const d = content.admin.bookings.detail;
const pay = content.booking.payment;
const gcash = content.enums.paymentMethod.gcash;
const INSTRUCTIONS = "Account name: Ramon V. (0917 123 4567)";

/** The Owner opens Payment Options and gives GCash the company's QR code. */
async function offerGcashByQr(page: Page) {
  await loginAs(page);
  await visit(page, "/admin/payment-options");
  await expect(page.getByRole("heading", { level: 1, name: t.title })).toBeVisible();

  await page.getByRole("button", { name: new RegExp(gcash) }).click();
  const panel = page.getByRole("region", { name: new RegExp(gcash) });
  await panel.getByLabel(`${t.qr.title}: ${gcash}`).setInputFiles({
    name: "gcash-qr.png",
    mimeType: "image/png",
    buffer: await QRCode.toBuffer("https://example.com/gcash"),
  });
  await expect(panel.getByRole("img", { name: t.qr.alt(gcash) })).toBeVisible();
  await panel.getByLabel(t.instructionsLabel).fill(INSTRUCTIONS);
  await panel.getByRole("button", { name: t.instructionsSave }).click();
  await expect(page.getByText(t.instructionsSaved).first()).toBeVisible();

  const [options] = await runSql<{ qr: string | null; instructions: string }>(`
    select (select qr_image_path from public.payment_options where method = 'gcash') as qr,
      (select instructions from public.payment_options where method = 'gcash') as instructions`);
  expect(options.qr).toMatch(/^gcash\/.+\.png$/);
  expect(options.instructions).toBe(INSTRUCTIONS);
}

async function openAsStaff(page: Page, reference: string) {
  await visit(page, `/admin/bookings?q=${reference}`);
  await page.getByRole("link", { name: reference }).click();
  await expect(page.getByRole("heading", { level: 1, name: reference })).toBeVisible();
}

test("the customer pays by the company's GCash QR code and staff mark the booking paid", async ({ page, browser }) => {
  const { reference, email, total } = await addApprovedBooking(page);
  await offerGcashByQr(page);

  const customer = await (await browser.newContext()).newPage();
  await test.step("Pay page: the QR code is only offered once paying online did not work", async () => {
    await openOwnBooking(customer, `/book/pay/${reference}`, email);
    await expect(customer.getByRole("heading", { level: 1, name: pay.title })).toBeVisible();
    await expect(customer.getByRole("heading", { name: pay.qrFallback.title })).toHaveCount(0);
    await customer.getByRole("radio", { name: new RegExp(`^${pay.plans.full.label}`) }).check();
    await customer.getByLabel(pay.terms).check();
    await customer.getByRole("button", { name: pay.pay(formatCurrency(total)) }).click();
    await customer.getByRole("button", { name: pay.mockCheckout.cancel }).click();

    await customer.getByRole("radio", { name: new RegExp(`^${pay.plans.full.label}`) }).check();
    await expect(customer.getByRole("heading", { name: pay.qrFallback.title })).toBeVisible();
    await expect(customer.getByRole("img", { name: pay.manual.imageAlt(gcash) })).toBeVisible();
    await expect(customer.getByText(INSTRUCTIONS)).toBeVisible();
  });

  await test.step("The server refuses a QR code that is not offered", async () => {
    const response = await customer.request.post("/api/payments", { data: { reference, email, plan: "full", qrMethod: "wise" } });
    expect(response.status()).toBe(409);
    expect((await response.json()).error.code).toBe("method_unavailable");
  });

  await test.step("The customer submits the payment for approval, and the booking waits for staff", async () => {
    await uploadPaymentProof(customer);
    await customer.getByLabel(pay.manual.receiptLabel).fill("5012 345 678");
    await customer.getByLabel(pay.terms).check();
    await customer.getByRole("button", { name: pay.qrFallback.submit }).click();
    await expect(customer.getByRole("heading", { level: 1, name: content.booking.pay.reportedTitle })).toBeVisible();

    const [row] = await runSql<{ status: string; method: string; provider_ref: string; booking: string }>(`
      select p.status, p.method, p.provider_ref, b.status as booking
      from public.payments p join public.bookings b on b.id = p.booking_id where b.reference = '${reference}'`);
    expect(row).toEqual({ status: "processing", method: "gcash", provider_ref: "5012 345 678", booking: "approved" });
  });

  await test.step("Staff see the reported payment and mark the booking paid in full", async () => {
    await openAsStaff(page, reference);
    const status = page.getByRole("region", { name: d.status, exact: true });
    await expect(status).toContainText(d.markPaidInFull.reported(gcash));
    await status.getByRole("button", { name: d.markPaidInFull.button }).click();
    const dialog = page.getByRole("dialog", { name: d.markPaidInFull.title(reference) });
    await expect(dialog.getByLabel(d.markPaidInFull.methodLabel)).toHaveValue("gcash");
    await dialog.getByRole("button", { name: d.markPaidInFull.confirm }).click();
    await expect(status.getByText(content.enums.bookingStatus.confirmed, { exact: true })).toBeVisible();

    const [row] = await runSql<{ status: string; booking: string }>(`
      select p.status, b.status as booking
      from public.payments p join public.bookings b on b.id = p.booking_id where b.reference = '${reference}'`);
    expect(row).toEqual({ status: "paid", booking: "confirmed" });
  });

  await test.step("The customer's booking now shows as confirmed", async () => {
    await visit(customer, `/book/confirmation/${reference}`);
    await expect(customer.getByRole("heading", { level: 1, name: content.booking.confirmation.titleConfirmed })).toBeVisible();
  });
});

test("staff mark a booking paid that the customer paid another way", async ({ page }) => {
  const { reference } = await addApprovedBooking(page);
  await loginAs(page);
  await openAsStaff(page, reference);

  const status = page.getByRole("region", { name: d.status, exact: true });
  await status.getByRole("button", { name: d.markPaidInFull.button }).click();
  const dialog = page.getByRole("dialog", { name: d.markPaidInFull.title(reference) });
  await dialog.getByLabel(d.markPaidInFull.methodLabel).selectOption("maya");
  await dialog.getByRole("button", { name: d.markPaidInFull.confirm }).click();
  await expect(status.getByText(content.enums.bookingStatus.confirmed, { exact: true })).toBeVisible();

  const [row] = await runSql<{ method: string; status: string }>(`
    select p.method, p.status from public.payments p join public.bookings b on b.id = p.booking_id
    where b.reference = '${reference}'`);
  expect(row).toEqual({ method: "maya", status: "paid" });
});

test("only roles with Payment options can open the page", async ({ page }) => {
  await loginAs(page, "/admin/login", "operations@carrental.example");
  await visit(page, "/admin/payment-options");
  await expect(page.getByRole("heading", { level: 1, name: content.admin.forbidden.title })).toBeVisible();
});
