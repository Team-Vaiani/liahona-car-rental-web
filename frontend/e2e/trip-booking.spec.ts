import { expect, test, type Page } from "./test";
import { content } from "../src/content";
import { formatCurrency } from "../src/lib/currency";
import { loginAs, pageAlerts, visit } from "./helpers";
import { runSql } from "./db";

const b = content.booking;
const tb = content.tripBooking;
const s = content.admin.bookings;
const d = s.detail;

/** Fills the trip booking form (a transfer: pick-up and drop-off), sends it, and returns the reference. */
async function bookTransfer(page: Page, name: string): Promise<string> {
  await visit(page, "/special-offers/airport-to-hotel");
  await page.getByRole("complementary", { name: content.tourDetail.priceLabel.transfers }).getByRole("link", { name: content.tourDetail.book }).click();
  await expect(page.getByRole("heading", { level: 1, name: tb.title("Airport to Hotel (City Area)") })).toBeVisible();

  // Nothing is sent until every field and the terms are there. No ID photo is asked for: our driver drives.
  await page.getByRole("button", { name: tb.submit }).click();
  await expect(pageAlerts(page).filter({ hasText: b.payment.termsError })).toBeVisible();

  await page.getByLabel(tb.passengers).fill("4");
  await page.getByLabel(tb.pickupPlace).fill("Iloilo International Airport");
  await page.getByLabel(tb.dropoffPlace).fill("Days Hotel, Iloilo City");
  await page.getByLabel(b.details.name).fill(name);
  await page.getByLabel(b.details.email).fill("tess.trip@example.com");
  await page.getByLabel(b.details.phone).fill("0917 123 4567");
  await expect(page.getByLabel(b.documents.kinds.validId.label, { exact: true })).toHaveCount(0);
  await page.getByLabel(b.payment.terms).check();
  await page.getByRole("button", { name: tb.submit }).click();

  await expect(page).toHaveURL(/\/book\/pay\/RC-[A-Z2-9]{6}$/);
  await expect(page.getByRole("heading", { level: 1, name: b.payment.title })).toBeVisible();
  return page.url().split("/").pop()!;
}

/** Pays the whole price on the demo checkout page. */
async function payByCard(page: Page, amount: number) {
  await page.getByRole("radio", { name: new RegExp(`^${b.payment.plans.full.label}`) }).check();
  await page.getByLabel(b.payment.terms).check();
  await page.getByRole("button", { name: b.payment.pay(formatCurrency(amount)) }).click();
  await page.getByRole("button", { name: b.payment.mockCheckout.pay(formatCurrency(amount)) }).click();
  await expect(page.getByRole("heading", { level: 1, name: b.confirmation.titlePending })).toBeVisible();
}

test("a customer books and pays for a transfer, and staff confirm it from the Tours list", async ({ page }) => {
  const reference = await bookTransfer(page, "Tess Trip");

  const summary = page.getByRole("region", { name: b.summary.title });
  await expect(summary).toContainText("Airport to Hotel (City Area)");
  await expect(summary).toContainText(b.summary.dropoff);
  await expect(summary).toContainText("Days Hotel, Iloilo City");
  await payByCard(page, 2000);

  const [row] = await runSql<{ trip_name: string; vehicle_id: string | null; passengers: number; documents: number }>(
    `select trip_name, vehicle_id, passengers,
       (select count(*)::int from public.booking_documents d where d.booking_id = b.id) as documents
     from public.bookings b where reference = '${reference}'`,
  );
  expect(row).toEqual({ trip_name: "Airport to Hotel (City Area)", vehicle_id: null, passengers: 4, documents: 0 });

  await loginAs(page);
  await visit(page, "/admin/bookings");
  await expect(page.getByRole("heading", { level: 1, name: s.title })).toBeVisible();
  // Car bookings and tours are separate lists.
  await expect(page.getByRole("link", { name: reference })).toHaveCount(0);
  await page.getByRole("tab", { name: new RegExp(`^${s.lists.tours}`) }).click();
  await expect(page).toHaveURL(/list=tours/);
  await page.getByRole("link", { name: reference }).click();

  await expect(page.getByRole("heading", { level: 1, name: reference })).toBeVisible();
  await expect(page.getByRole("link", { name: d.backTours })).toBeVisible();
  // A trip has no documents: staff approve the booking itself, and there are no photos to reject.
  const check = page.getByRole("region", { name: d.bookingCheck.title });
  await expect(check).toContainText(d.bookingCheck.description);
  await expect(check.getByRole("button", { name: b.documents.view(b.documents.kinds.validId.label) })).toHaveCount(0);
  await expect(check.getByRole("button", { name: d.documents.reject })).toHaveCount(0);
  await check.getByRole("button", { name: d.bookingCheck.approve }).click();
  await expect(page.getByRole("region", { name: d.status }).getByText(content.enums.bookingStatus.confirmed)).toBeVisible();
  await expect(page.getByRole("button", { name: d.tripActions.active })).toBeVisible();
});

test("staff decline a paid tour with a quick-pick reason, and it is refunded", async ({ page }) => {
  const reference = await bookTransfer(page, "Rey Refund");
  await payByCard(page, 2000);

  await loginAs(page);
  await visit(page, "/admin/bookings?list=tours");
  await page.getByRole("link", { name: reference }).click();
  await page.getByRole("button", { name: d.refund.declineButton }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: d.quickReasons.decline[2] }).click();
  await expect(dialog.getByLabel(d.refund.reasonLabel)).toHaveValue(d.quickReasons.decline[2]);
  // The picked reason can still be changed before sending.
  await dialog.getByLabel(d.refund.reasonLabel).fill(`${d.quickReasons.decline[2]} Sorry!`);
  await dialog.getByRole("button", { name: d.refund.confirm }).click();
  await expect(dialog).toBeHidden();

  const [row] = await runSql<{ status: string; cancellation_reason: string; payment: string }>(
    `select b.status::text, b.cancellation_reason, p.status::text as payment
     from public.bookings b join public.payments p on p.booking_id = b.id where reference = '${reference}'`,
  );
  expect(row).toEqual({ status: "cancelled", cancellation_reason: `${d.quickReasons.decline[2]} Sorry!`, payment: "refunded" });
});

test("the van hire is priced by the day", async ({ page }) => {
  await visit(page, "/special-offers/private-van-with-driver/book");
  await page.getByLabel(tb.days).selectOption("3");
  const summary = page.getByRole("region", { name: b.summary.title });
  await expect(summary).toContainText(b.summary.days(3));
  await expect(summary).toContainText(formatCurrency(6500 * 3));
  await expect(page.getByLabel(tb.dropoffPlace)).toHaveCount(0);
});
