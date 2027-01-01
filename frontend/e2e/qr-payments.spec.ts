import QRCode from "qrcode";
import type { Page } from "@playwright/test";
import { content } from "../src/content";
import { formatCurrency } from "../src/lib/currency";
import { splitDownPayment } from "../src/lib/pricing";
import { runSql } from "./db";
import { addApprovedBooking, expectNoA11yViolations, loginAs, openOwnBooking, pageAlerts, uploadPaymentProof, visit } from "./helpers";
import { expect, test } from "./test";

/** How customers pay without PayMongo: the company's QR code, confirmed by staff once the money arrives. */
test.skip(!process.env.E2E_QR_ONLY, "Needs a build with online payments off (NEXT_PUBLIC_SHOW_MOCK_CONTROLS=false)");

const pay = content.booking.payment;
const d = content.admin.bookings.detail;
const o = content.admin.paymentOptions;
const gcash = content.enums.paymentMethod.gcash;

async function uploadGcashQr(page: Page) {
  await loginAs(page);
  await uploadGcashQrAgain(page);
}

/** The same, already signed in. */
async function uploadGcashQrAgain(page: Page) {
  await visit(page, "/admin/payment-options");
  await expect(page.getByText(o.offline.qrDescription)).toBeVisible();
  await expect(page.getByRole("main")).not.toContainText("PayMongo");
  await page.getByRole("button", { name: new RegExp(gcash) }).click();
  const panel = page.getByRole("region", { name: new RegExp(gcash) });
  await panel.getByLabel(`${o.qr.title}: ${gcash}`).setInputFiles({
    name: "gcash-qr.png",
    mimeType: "image/png",
    buffer: await QRCode.toBuffer("https://example.com/gcash"),
  });
  await expect(panel.getByRole("img", { name: o.qr.alt(gcash) })).toBeVisible();
}

async function openAsStaff(page: Page, reference: string) {
  await visit(page, `/admin/bookings?q=${reference}`);
  await page.getByRole("link", { name: reference }).click();
  await expect(page.getByRole("heading", { level: 1, name: reference })).toBeVisible();
  return page.getByRole("region", { name: d.status, exact: true });
}

async function sayPaid(customer: Page, plan: "full" | "down_payment", receipt: string) {
  await customer.getByRole("radio", { name: new RegExp(`^${pay.plans[plan].label}`) }).check();
  await expect(customer.getByRole("img", { name: pay.manual.imageAlt(gcash) })).toBeVisible();
  await customer.getByLabel(pay.manual.receiptLabel).fill(receipt);
  await customer.getByLabel(pay.terms).check();
  await customer.getByRole("button", { name: pay.offline.qrSubmit }).click();
  await expect(customer.getByText(pay.manual.proofRequired)).toBeVisible();
  await uploadPaymentProof(customer);
  await customer.getByRole("button", { name: pay.offline.qrSubmit }).click();
  await expect(customer.getByRole("heading", { level: 1, name: content.booking.pay.reportedTitle })).toBeVisible();
}

const saved = (reference: string) =>
  runSql<{ method: string; status: string; down: number | null; booking: string }>(`
    select p.method, p.status, p.down_payment_amount as down, b.status as booking
    from public.payments p join public.bookings b on b.id = p.booking_id where b.reference = '${reference}'`);

const proofFiles = async (reference: string) =>
  (
    await runSql<{ n: number }>(`select count(*)::int as n from storage.objects o join public.bookings b
      on o.name like 'payments/' || b.id || '/%' where b.reference = '${reference}'`)
  )[0].n;

test("without a QR code, the customer is asked to contact us", async ({ page }) => {
  const { reference, email } = await addApprovedBooking(page);
  await openOwnBooking(page, `/book/pay/${reference}`, email);
  await expect(page.getByText(pay.offline.contactTitle)).toBeVisible();
  await expect(page.getByRole("radio")).toHaveCount(0);
  const refused = await page.request.post("/api/payments", { data: { reference, email, plan: "full" } });
  expect(refused.status()).toBe(502);
});

test("a payment that did not arrive, then a down payment that did", async ({ page, browser }) => {
  const { reference, email, total } = await addApprovedBooking(page);
  const { downPayment } = splitDownPayment(total);
  await uploadGcashQr(page);
  const customer = await (await browser.newContext()).newPage();

  await test.step("The customer scans the code and says they paid in full", async () => {
    await openOwnBooking(customer, `/book/pay/${reference}`, email);
    await expect(customer.getByText(pay.gatewayNotice)).toHaveCount(0);
    await sayPaid(customer, "full", "111");
    expect(await saved(reference)).toEqual([{ method: "gcash", status: "processing", down: null, booking: "approved" }]);
  });

  await test.step("The money did not arrive: the booking waits for payment again", async () => {
    const status = await openAsStaff(page, reference);
    await expect(status).toContainText(d.markPaidInFull.reported(gcash));
    await status.getByRole("button", { name: d.markPaidInFull.viewProof }).click();
    const picture = page.getByRole("dialog").getByRole("img", { name: d.markPaidInFull.proof });
    await expect.poll(() => picture.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
    await page.keyboard.press("Escape");
    await status.getByRole("button", { name: d.markPaidInFull.notReceivedButton }).click();
    const dialog = page.getByRole("dialog", { name: d.markPaidInFull.notReceivedTitle });
    await dialog.getByRole("button", { name: d.markPaidInFull.notReceivedConfirm }).click();
    await expect(status).toContainText(d.documents.awaitingPayment);
    expect(await saved(reference)).toEqual([]);
    await expect.poll(() => proofFiles(reference)).toBe(0);
  });

  await test.step("The customer pays the down payment, and staff confirm it", async () => {
    await openOwnBookingAgain(customer, reference);
    await sayPaid(customer, "down_payment", "222");
    await page.reload();
    const status = page.getByRole("region", { name: d.status, exact: true });
    await expect(status).toContainText(d.markPaidInFull.reportedDownPayment(gcash));
    await status.getByRole("button", { name: d.markPaidInFull.downPaymentButton }).click();
    const dialog = page.getByRole("dialog", { name: d.markPaidInFull.downPaymentTitle });
    await expect(dialog).toContainText(formatCurrency(downPayment));
    await expect(dialog.getByLabel(d.markPaidInFull.methodLabel)).toHaveValue("gcash");
    await dialog.getByRole("button", { name: d.markPaidInFull.downPaymentConfirm }).click();
    await expect(status.getByText(content.enums.bookingStatus.confirmed, { exact: true })).toBeVisible();
    expect(await saved(reference)).toEqual([{ method: "pay_at_pickup", status: "pending", down: downPayment, booking: "confirmed" }]);
    await expect(page.getByRole("button", { name: d.markPaidInFull.viewProof })).toBeVisible();
    const emails = await runSql<{ event: string }>(`
      select o.event from public.email_outbox o join public.bookings b on b.id = o.booking_id
      where b.reference = '${reference}' and o.event = 'booking_confirmed'`);
    expect(emails).toHaveLength(1);
  });
});

/** The email is remembered in this browser, so the pay page opens without asking again. */
async function openOwnBookingAgain(customer: Page, reference: string) {
  await visit(customer, `/book/pay/${reference}`);
  await expect(customer.getByRole("heading", { level: 1, name: pay.title })).toBeVisible();
}

test("staff record a down payment the customer did not report", async ({ page }) => {
  const { reference, total } = await addApprovedBooking(page);
  await loginAs(page);
  const status = await openAsStaff(page, reference);
  await status.getByRole("button", { name: d.markPaidInFull.downPaymentButton }).click();
  const dialog = page.getByRole("dialog", { name: d.markPaidInFull.downPaymentTitle });
  await dialog.getByLabel(d.markPaidInFull.methodLabel).selectOption("maya");
  await dialog.getByRole("button", { name: d.markPaidInFull.downPaymentConfirm }).click();
  await expect(status.getByText(content.enums.bookingStatus.confirmed, { exact: true })).toBeVisible();
  expect(await saved(reference)).toEqual([
    { method: "pay_at_pickup", status: "pending", down: splitDownPayment(total).downPayment, booking: "confirmed" },
  ]);
});

test("the answer is lost after the payment was saved: the customer is told it was sent", async ({ page }) => {
  const { reference, email } = await addApprovedBooking(page);
  await uploadGcashQr(page);
  await openOwnBooking(page, `/book/pay/${reference}`, email);
  await page.getByRole("radio", { name: new RegExp(`^${pay.plans.full.label}`) }).check();
  await page.getByLabel(pay.terms).check();
  await uploadPaymentProof(page);

  // Nothing reaches the server: not saved, and the page never says the money was not sent.
  await page.route("**/api/payments", (route) => route.abort());
  await page.getByRole("button", { name: pay.offline.qrSubmit }).click();
  await expect(page.getByText(pay.qrErrors.unknown.title)).toBeVisible();
  expect(await saved(reference)).toEqual([]);
  await page.unroute("**/api/payments");

  await page.route("**/api/payments", async (route) => {
    await route.fetch();
    await route.abort();
  });
  await page.getByRole("button", { name: pay.offline.qrSubmit }).click();
  await expect(page.getByRole("heading", { level: 1, name: content.booking.pay.reportedTitle })).toBeVisible();
  expect(await saved(reference)).toHaveLength(1);
  expect(await proofFiles(reference)).toBe(1);

  await test.step("Staff are warned before refunding a payment nobody has checked", async () => {
    const status = await openAsStaff(page, reference);
    await status.getByRole("button", { name: d.refund.declineButton }).click();
    await expect(page.getByRole("dialog").getByText(d.refund.notChecked)).toBeVisible();
  });
});

test("two staff members: an old page cannot turn a down payment into a full payment", async ({ page }) => {
  const { reference, email } = await addApprovedBooking(page);
  await runSql(`alter table public.bookings disable trigger user;
    update public.bookings set status = 'pending', documents_status = 'pending', approved_at = null where reference = '${reference}';
    alter table public.bookings enable trigger user`);
  await uploadGcashQr(page);
  await openOwnBooking(page, `/book/pay/${reference}`, email);
  await sayPaid(page, "down_payment", "333");
  const first = await openAsStaff(page, reference);
  const other = await page.context().newPage();
  const second = await openAsStaff(other, reference);

  await first.getByRole("button", { name: d.markPaidInFull.downPaymentButton }).click();
  await page.getByRole("dialog").getByRole("button", { name: d.markPaidInFull.downPaymentConfirm }).click();
  await expect(first).not.toContainText(d.markPaidInFull.reportedDownPayment(gcash));

  await second.getByRole("button", { name: d.markPaidInFull.button }).click();
  await other.getByRole("dialog").getByRole("button", { name: d.markPaidInFull.confirm }).click();
  await expect(other.getByText(d.markPaidInFull.notPayable).first()).toBeVisible();
  expect((await saved(reference))[0]).toMatchObject({ method: "pay_at_pickup", status: "pending" });
});

test("the owner adds a QR code of their own, a customer pays by it, and it can be renamed and deleted", async ({ page, browser }) => {
  const { reference, email, total } = await addApprovedBooking(page);
  await loginAs(page);
  await visit(page, "/admin/payment-options");
  const picture = { name: "bpi.png", mimeType: "image/png", buffer: await QRCode.toBuffer("https://example.com/bpi") };

  await test.step("Adding it: the name and the picture are needed, and a name is used once", async () => {
    await page.getByRole("button", { name: o.own.add }).click();
    const dialog = page.getByRole("dialog", { name: o.own.addTitle });
    await dialog.getByRole("button", { name: o.own.add }).click();
    await expect(dialog.getByText(o.own.nameRequired)).toBeVisible();
    await expect(dialog.getByText(o.own.pictureRequired)).toBeVisible();
    await dialog.getByLabel(o.own.name).fill("gcash");
    await expect(dialog.getByText(o.own.nameTaken)).toBeVisible();
    await dialog.getByLabel(o.own.name).fill(" BPI ");
    await dialog.getByLabel(o.own.picture).setInputFiles({ ...picture, mimeType: "text/plain", name: "bpi.txt" });
    await expect(dialog.getByText(o.qr.wrongType)).toBeVisible();
    await dialog.getByLabel(o.own.picture).setInputFiles(picture);
    await dialog.getByLabel(o.instructionsLabel).fill("Liahona, 1234 5678 90");
    await expectNoA11yViolations(page);
    await dialog.getByRole("button", { name: o.own.add }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByRole("button", { name: /^BPI/ })).toContainText(o.badges.on);
  });

  const customer = await (await browser.newContext()).newPage();
  await test.step("The customer chooses it and pays the down payment", async () => {
    await uploadGcashQrAgain(page);
    await openOwnBooking(customer, `/book/pay/${reference}`, email);
    await customer.getByRole("radio", { name: new RegExp(`^${pay.plans.down_payment.label}`) }).check();
    await customer.getByRole("radio", { name: "BPI" }).check();
    await expect(customer.getByRole("img", { name: pay.manual.imageAlt("BPI") })).toBeVisible();
    await expect(customer.getByText("Liahona, 1234 5678 90")).toBeVisible();
    await customer.getByLabel(pay.terms).check();
    await uploadPaymentProof(customer);
    await customer.getByRole("button", { name: pay.offline.qrSubmit }).click();
    await expect(customer.getByRole("heading", { level: 1, name: content.booking.pay.reportedTitle })).toBeVisible();
  });

  await test.step("Renamed and deleted meanwhile: the payment keeps its name", async () => {
    await page.reload();
    await page.getByRole("button", { name: /^BPI/ }).click();
    await page.getByLabel(o.own.name).fill("BPI Savings");
    await page.getByRole("button", { name: o.own.rename }).click();
    await page.getByRole("button", { name: /^BPI Savings/ }).waitFor();
    await page.getByRole("button", { name: o.own.delete }).click();
    await page.getByRole("dialog").getByRole("button", { name: o.own.delete }).click();
    await expect(page.getByRole("button", { name: /^BPI/ })).toHaveCount(0);
    expect(await runSql("select 1 from public.own_qr_codes")).toEqual([]);
  });

  await test.step("Staff confirm it", async () => {
    const status = await openAsStaff(page, reference);
    await expect(status).toContainText(d.markPaidInFull.reportedDownPayment("BPI"));
    await status.getByRole("button", { name: d.markPaidInFull.downPaymentButton }).click();
    const dialog = page.getByRole("dialog", { name: d.markPaidInFull.downPaymentTitle });
    await expect(dialog.getByLabel(d.markPaidInFull.methodLabel).locator("option:checked")).toHaveText("BPI");
    await dialog.getByRole("button", { name: d.markPaidInFull.downPaymentConfirm }).click();
    await expect(status.getByText(content.enums.bookingStatus.confirmed, { exact: true })).toBeVisible();
    await expect(page.getByRole("region", { name: d.payment, exact: true })).toContainText(d.downPayment("BPI"));
    const [row] = await runSql(`select p.down_payment_method as method, p.method_name as name, p.down_payment_amount as amount
      from public.payments p join public.bookings b on b.id = p.booking_id where b.reference = '${reference}'`);
    expect(row).toEqual({ method: "other", name: "BPI", amount: splitDownPayment(total).downPayment });
    await visit(customer, `/book/confirmation/${reference}`);
    await expect(customer.getByRole("main")).toContainText("BPI");
  });
});

test("a QR code deleted while the customer pays is refused, and nothing is saved", async ({ page }) => {
  const { reference, email } = await addApprovedBooking(page);
  const [{ id }] = await runSql<{ id: string }>(
    "insert into public.own_qr_codes (name, qr_image_path) values ('BPI', 'other/x.png') returning id");
  await openOwnBooking(page, `/book/pay/${reference}`, email);
  await page.getByRole("radio", { name: new RegExp(`^${pay.plans.full.label}`) }).check();
  await page.getByLabel(pay.terms).check();
  await uploadPaymentProof(page);
  await runSql(`delete from public.own_qr_codes where id = '${id}'`);
  await page.getByRole("button", { name: pay.offline.qrSubmit }).click();
  await expect(page.getByText(pay.qrErrors.method_unavailable.title)).toBeVisible();
  expect(await saved(reference)).toEqual([]);
  expect(await proofFiles(reference)).toBe(0);
});

test("a lost connection is not called a booking that does not exist", async ({ page }) => {
  const { reference, email } = await addApprovedBooking(page);
  await page.route("**/rpc/get_own_booking", (route) => route.abort());
  await openOwnBooking(page, `/book/pay/${reference}`, email);
  await expect(pageAlerts(page)).toContainText(content.states.errorTitle);
  await page.unroute("**/rpc/get_own_booking");
  await page.getByRole("button", { name: content.booking.access.continue }).click();
  await expect(page.getByRole("heading", { level: 1, name: pay.title })).toBeVisible();
});

test("a vehicle that does not exist shows one header and one footer", async ({ page }) => {
  await visit(page, "/vehicles/no-such-car");
  await expect(page.getByRole("heading", { level: 1, name: content.states.notFoundTitle })).toBeVisible();
  await expect(page.getByRole("banner")).toHaveCount(1);
  await expect(page.getByRole("contentinfo")).toHaveCount(1);
});
