import { expect, test, type Page } from "./test";
import { content } from "../src/content";
import { formatCurrency } from "../src/lib/currency";
import { addMonthsISO } from "../src/lib/dates";
import { splitCancellation, splitDownPayment } from "../src/lib/pricing";
import { addApprovedBooking, dateFromToday, expectNoA11yViolations, loginAs, openOwnBooking, visit } from "./helpers";
import { runSql } from "./db";

/** The booking system follows the Rental Terms (…_follow_rental_terms.sql). */

const b = content.booking;
const d = content.admin.bookings.detail;

/** A confirmed booking with its payment, open on the staff page. */
async function openConfirmed(page: Page, plan: "full" | "down", dates = "") {
  const { reference, total } = await addApprovedBooking(page);
  const { downPayment } = splitDownPayment(total);
  if (dates) {
    await runSql(`alter table public.bookings disable trigger bookings_before_update; ${dates.replaceAll("$REF", reference)};
      alter table public.bookings enable trigger bookings_before_update`);
  }
  await runSql(`
    insert into public.payments (booking_id, method, amount, status, provider_ref, gateway, down_payment_method, down_payment_amount)
    select id, ${plan === "full" ? "'gcash', total, 'paid', 'pay_1', 'mock', null, null" : `'pay_at_pickup', total, 'pending', 'pay_1', 'mock', 'gcash', ${downPayment}`}
    from public.bookings where reference = '${reference}'`);
  await runSql(`update public.bookings set status = 'confirmed' where reference = '${reference}'`);
  await loginAs(page);
  await visit(page, `/admin/bookings?q=${reference}`);
  await page.getByRole("link", { name: reference }).click();
  const status = page.getByRole("region", { name: d.status, exact: true });
  await expect(status).toBeVisible();
  return { reference, total, downPayment, status, dialog: page.getByRole("dialog") };
}

const kind = (name: keyof typeof d.refund.kinds) => new RegExp(d.refund.kinds[name].label);
const cancelled = content.enums.bookingStatus.cancelled;

test("4.2: the customer cancels a booking paid in full, and 80% goes back", async ({ page }) => {
  const { reference, total, status, dialog } = await openConfirmed(page, "full");
  const { fee, refund } = splitCancellation(total);
  await status.getByRole("button", { name: d.refund.cancelButton }).click();
  await dialog.getByRole("button", { name: d.refund.confirm }).click();
  await expect(dialog.getByText(d.refund.kindRequired)).toBeVisible();
  // The pick-up is still ahead, so it cannot be a no-show.
  await expect(dialog.getByRole("radio")).toHaveCount(2);
  await dialog.getByRole("radio", { name: kind("customer") }).check();
  await expect(dialog).toContainText(d.refund.description(formatCurrency(refund), content.enums.paymentMethod.gcash));
  await expect(dialog).toContainText(d.refund.kept(formatCurrency(fee)));
  await expectNoA11yViolations(page);
  await dialog.getByRole("button", { name: d.refund.confirm }).click();
  await expect(status.getByText(cancelled, { exact: true })).toBeVisible();
  await expect(status).toContainText(d.refund.kinds.customer.label);
  await visit(page, `/book/confirmation/${reference}`);
  await expect(page.getByText(b.confirmation.subtitleRefunded(formatCurrency(refund)))).toBeVisible();
});

test("4.1: the customer cancels after the down payment, and it is kept", async ({ page }) => {
  const { reference, downPayment, status, dialog } = await openConfirmed(page, "down");
  await status.getByRole("button", { name: d.refund.cancelButton }).click();
  await dialog.getByRole("radio", { name: kind("customer") }).check();
  await expect(dialog).toContainText(d.refund.descriptionNone);
  await expect(dialog).toContainText(d.refund.kept(formatCurrency(downPayment)));
  await dialog.getByRole("button", { name: d.refund.confirmNone }).click();
  await expect(status.getByText(cancelled, { exact: true })).toBeVisible();
  await visit(page, `/book/confirmation/${reference}`);
  await expect(page.getByText(b.confirmation.subtitleKind.customer)).toBeVisible();
});

test("4.3: a no-show keeps the payment, and staff can make an exception", async ({ page }) => {
  const past = `update public.bookings set pickup_date = public.manila_today() - 1, return_date = public.manila_today() + 2 where reference = '$REF'`;
  const { total, status, dialog } = await openConfirmed(page, "full", past);
  await status.getByRole("button", { name: d.refund.cancelButton }).click();
  await dialog.getByRole("radio", { name: kind("no_show") }).check();
  await dialog.getByRole("button", { name: d.refund.confirmNone }).click();
  await expect(status).toContainText(d.refund.kinds.no_show.label);

  await status.getByRole("button", { name: d.refund.exceptionButton }).click();
  await dialog.getByLabel(d.refund.exceptionAmount).fill(String(total + 1));
  await dialog.getByLabel(d.refund.noteLabel).fill("They were in the hospital.");
  await dialog.getByRole("button", { name: d.refund.exceptionConfirm }).click();
  await expect(dialog.getByText(d.refund.exceptionAmountError(formatCurrency(total)))).toBeVisible();
  await dialog.getByLabel(d.refund.exceptionAmount).fill("500");
  await dialog.getByRole("button", { name: d.refund.exceptionConfirm }).click();
  await expect(page.getByRole("region", { name: d.payment, exact: true }).getByText(content.enums.paymentStatus.refunded, { exact: true })).toBeVisible();
  await expect(status.getByRole("button", { name: d.refund.exceptionButton })).toHaveCount(0);
});

test("3.1 and 4.4: a change joins the balance, which is paid before the vehicle is released", async ({ page }) => {
  const { total, downPayment, status, dialog } = await openConfirmed(page, "down");
  const start = status.getByRole("button", { name: d.actions.active });
  await expect(start).toBeDisabled();
  await expect(status).toContainText(d.balanceFirst);

  await status.getByRole("button", { name: d.change.button }).click();
  await dialog.getByRole("button", { name: d.change.save }).click();
  await expect(dialog.getByText(d.change.unchanged)).toBeVisible();
  await dialog.getByLabel(d.change.vehicle, { exact: true }).selectOption({ label: "Toyota Fortuner" });
  await dialog.getByLabel(d.change.charge).fill("2500");
  await expectNoA11yViolations(page);
  await dialog.getByRole("button", { name: d.change.save }).click();
  await expect(page.getByRole("region", { name: d.change.historyTitle })).toContainText(d.change.chargeLine(formatCurrency(2500)));
  const summary = page.getByRole("region", { name: b.summary.title });
  await expect(summary).toContainText("Toyota Fortuner");
  await expect(summary).toContainText(formatCurrency(total + 2500));
  const payment = page.getByRole("region", { name: d.payment, exact: true });
  await expect(payment).toContainText(formatCurrency(total + 2500 - downPayment));

  await payment.getByRole("button", { name: d.markPaid }).click();
  await start.click();
  await expect(status.getByText(content.enums.bookingStatus.active, { exact: true })).toBeVisible();

  // 7.2: once started, only the return can change. One more day costs one more day.
  await status.getByRole("button", { name: d.change.extendButton }).click();
  await expect(dialog.getByLabel(d.change.vehicle)).toHaveCount(0);
  await dialog.getByLabel(d.change.returnTime).click();
  await page.getByRole("option", { name: "6:00 PM", exact: true }).click();
  const day = total / 3;
  await expect(dialog).toContainText(d.change.newTotal(formatCurrency(total + 2500 + day), formatCurrency(total + 2500)));
  await dialog.getByLabel(d.change.charge).fill("700");
  await dialog.getByRole("button", { name: d.change.save }).click();
  await expect(status).toContainText(d.extraDue(formatCurrency(day + 700)));
  await status.getByRole("button", { name: d.receiveExtra(formatCurrency(day + 700)) }).click();
  await expect(status).not.toContainText(d.extraDue(formatCurrency(day + 700)));
});

test("a shorter rental costs less, and what was paid above it goes back", async ({ page }) => {
  const { total, status, dialog } = await openConfirmed(page, "full");
  const newTotal = (total / 3) * 2;
  const back = formatCurrency(total - newTotal);
  await status.getByRole("button", { name: d.change.button }).click();
  await dialog.getByLabel(d.change.returnDate).click();
  await expect(page.getByRole("grid").locator("button:focus")).toBeVisible();
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("grid")).toHaveCount(0);
  await expect(dialog).toContainText(d.change.days(3, 2));
  await expect(dialog).toContainText(d.change.newTotal(formatCurrency(newTotal), formatCurrency(total)));
  await expect(dialog).toContainText(d.change.toRefund(back));
  await expectNoA11yViolations(page);
  await dialog.getByRole("button", { name: d.change.save }).click();

  await expect(status).toContainText(d.overpaid(back));
  await expect(page.getByRole("region", { name: b.summary.title })).toContainText(b.summary.toRefund);
  await status.getByRole("button", { name: d.difference.button }).click();
  await expect(dialog).toContainText(d.difference.description(back, content.enums.paymentMethod.gcash));
  await expectNoA11yViolations(page);
  await dialog.getByRole("button", { name: d.difference.confirm }).click();
  await expect(status).not.toContainText(d.overpaid(back));
  await expect(status.getByText(content.enums.bookingStatus.confirmed, { exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: d.payment, exact: true })).toContainText(formatCurrency(newTotal));
});

test("another car comes at its own rate: a dearer one can keep the booked rate, a cheaper one costs less", async ({ page }) => {
  const { total, status, dialog } = await openConfirmed(page, "full");
  await status.getByRole("button", { name: d.change.button }).click();
  // The van is ₱4,500 a day, the booked SUV ₱4,000.
  await dialog.getByLabel(d.change.vehicle, { exact: true }).selectOption({ label: "Toyota HiAce Grandia" });
  await expect(dialog).toContainText(d.change.newTotal(formatCurrency(total + 1500), formatCurrency(total)));
  const keep = dialog.getByRole("checkbox", { name: d.change.keepRate(formatCurrency(4000)) });
  await keep.check();
  await expect(dialog).toContainText(d.change.sameTotal(formatCurrency(total)));
  await expectNoA11yViolations(page);

  // The sedan is ₱1,800 a day.
  await dialog.getByLabel(d.change.vehicle, { exact: true }).selectOption({ label: "Toyota Vios" });
  await expect(keep).toHaveCount(0);
  const back = formatCurrency(2200 * 3);
  await expect(dialog).toContainText(d.change.newTotal(formatCurrency(total - 6600), formatCurrency(total)));
  await expect(dialog).toContainText(d.change.toRefund(back));
  await dialog.getByRole("button", { name: d.change.save }).click();
  await expect(status).toContainText(d.overpaid(back));
  await expect(page.getByRole("region", { name: b.summary.title })).toContainText(formatCurrency(total - 6600));
  await status.getByRole("button", { name: d.difference.button }).click();
  await dialog.getByRole("button", { name: d.difference.confirm }).click();
  await expect(status).not.toContainText(d.overpaid(back));
});

test("3.2: a rental of exactly one month is arranged with the team", async ({ page }) => {
  const long = b.submit.errors.long_term;
  const pickupDate = dateFromToday(10);
  const open = (returnTime: string) =>
    page.evaluate(
      (rental) => sessionStorage.setItem("car-rental-booking-flow", JSON.stringify({ rental })),
      { pickupLocation: "Rizal Avenue", returnLocation: "Rizal Avenue", pickupDate, pickupTime: "10:00", returnDate: addMonthsISO(pickupDate, 1), returnTime },
    );
  await visit(page, "/terms");
  await open("10:00");
  await visit(page, "/book/dates");
  await expect(page.getByText(long.title)).toBeVisible();
  await expect(page.getByRole("main").getByRole("link", { name: long.action })).toHaveAttribute("href", "/contact");
  await page.getByRole("button", { name: b.common.continue }).click();
  await expect(page.getByText(content.validation.longTerm)).toBeVisible();
  await expect(page).toHaveURL(/\/book\/dates/);

  await open("09:00");
  await visit(page, "/book/dates");
  await expect(page.getByText(long.title)).toHaveCount(0);
  await page.getByRole("button", { name: b.common.continue }).click();
  await expect(page).toHaveURL(/\/book\/vehicle/);
});

test("the cancellation rules are shown where the customer pays", async ({ page }) => {
  const { reference, email, total } = await addApprovedBooking(page);
  const { fee, refund } = splitCancellation(total);
  await openOwnBooking(page, `/book/pay/${reference}`, email);
  const rules = page.getByRole("region", { name: b.payment.cancellation.title });
  await expect(rules).toContainText(b.payment.cancellation.downPayment);
  await expect(rules).toContainText(b.payment.cancellation.full(formatCurrency(fee), formatCurrency(refund)));
  await expect(rules).toContainText(b.payment.cancellation.noShow);
  await expectNoA11yViolations(page);
});
