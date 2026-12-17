import { expect, test, type Page } from "./test";
import { content } from "../src/content";
import { formatCurrency } from "../src/lib/currency";
import { runSql } from "./db";
import { fakeMaps, pinOf, tap } from "./fake-maps";
import { dateFromToday, expectNoA11yViolations, loginAs, uploadDocuments, visit } from "./helpers";

/**
 * Delivery (to the pick-up place) and collection (from the return place) fees, from the places' pins:
 * Puerto Princesa City ₱300 each, the airport ₱600 each. The map services are replaced by stand-ins
 * (./fake-maps.ts); the areas are the real ones in the database. Runs only when the site was built with
 * NEXT_PUBLIC_GEOAPIFY_API_KEY (any value).
 */

const b = content.booking;
const d = content.delivery;
const CITY = { lat: 9.7445, lng: 118.73 };
const AIRPORT = { lat: 9.7421, lng: 118.7587 };
const OUTSIDE = { lat: 9.95, lng: 118.78 };

test.beforeEach(async ({ page }) => {
  await fakeMaps(page);
});

/** Step 1 with a sedan for 2 days (₱3,600), pick-up pinned in the city from the link. */
async function openDates(page: Page) {
  const query = new URLSearchParams({
    pickupLocation: "Robinsons Place Palawan",
    pickupPoint: `${CITY.lat},${CITY.lng}`,
    pickupDate: dateFromToday(10),
    pickupTime: "10:00",
    returnDate: dateFromToday(12),
    returnTime: "10:00",
    vehicle: "toyota-vios",
  });
  await visit(page, `/book/dates?${query}`);
  const field = page.getByRole("combobox", { name: b.dates.pickupLocation });
  return (await field.count()) > 0;
}

test("pins in the city and at the airport add the delivery and collection fees to the booking", async ({ page }) => {
  test.skip(!(await openDates(page)), "Built without NEXT_PUBLIC_GEOAPIFY_API_KEY");

  // Returned to the same place in the city: both fees there.
  await expect(page.getByText(d.bothNote("Puerto Princesa City", formatCurrency(300), formatCurrency(300)))).toBeVisible();

  // Returned at the airport instead.
  await page.getByLabel(b.dates.differentReturn).check();
  await tap(page, content.places.returnMap, AIRPORT);
  await expect(page.getByRole("combobox", { name: b.dates.returnLocation })).not.toHaveValue("");
  await expect(page.getByText(d.collectionNote("Puerto Princesa International Airport", formatCurrency(600)))).toBeVisible();
  await expect(page.getByText(d.deliveryNote("Puerto Princesa City", formatCurrency(300)))).toBeVisible();

  await page.getByRole("button", { name: b.common.continue }).click();
  await expect(page).toHaveURL(/\/book\/vehicle/);
  const summary = page.getByRole("region", { name: b.summary.title });
  await expect(summary).toContainText(d.summaryDelivery("Puerto Princesa City"));
  await expect(summary).toContainText(d.summaryCollection("Puerto Princesa International Airport"));
  // 1,800 × 2 days + 300 + 600.
  await expect(summary).toContainText(formatCurrency(4500));

  await page.getByRole("link", { name: b.common.continue }).click();
  await page.getByLabel(b.details.name).fill("Gina Lopez");
  await page.getByLabel(b.details.email).fill("gina.lopez@example.com");
  await page.getByLabel(b.details.phone).fill("0917 555 0199");
  await uploadDocuments(page);
  await page.getByRole("button", { name: b.common.continue }).click();
  await page.getByRole("link", { name: b.check.toSubmit }).click();
  await page.getByLabel(b.payment.terms).check();
  await page.getByRole("button", { name: b.submit.send }).click();
  await expect(page.getByRole("heading", { level: 1, name: b.payment.title })).toBeVisible();

  const [row] = await runSql<{ pickup_area: string; return_area: string; delivery_fee: number; collection_fee: number; total: number }>(
    "select pickup_area, return_area, delivery_fee, collection_fee, total from public.bookings where pickup_location = 'Robinsons Place Palawan'",
  );
  expect(row).toEqual({ pickup_area: "city", return_area: "airport", delivery_fee: 300, collection_fee: 600, total: 4500 });

  // Staff see both pins above the addresses, and can open them in Google Maps.
  const [{ id }] = await runSql<{ id: string }>("select id from public.bookings where pickup_location = 'Robinsons Place Palawan'");
  await loginAs(page);
  await visit(page, `/admin/bookings/${id}`);
  const staffSummary = page.getByRole("region", { name: b.summary.title });
  await expect(staffSummary.getByRole("region", { name: content.places.pickupPin })).toBeVisible();
  await expect.poll(() => pinOf(page, content.places.pickupPin)).toEqual(CITY);
  await expect.poll(() => pinOf(page, content.places.returnPin)).toEqual(AIRPORT);
  await expect(staffSummary.getByRole("link", { name: content.places.openPin("10.720200, 122.562100") })).toHaveAttribute(
    "href",
    "https://www.google.com/maps/search/?api=1&query=10.7202,122.5621",
  );
  await expectNoA11yViolations(page);
});

test("a place outside the areas, or typed without a pin, has no fee and says our team arranges it", async ({ page }) => {
  test.skip(!(await openDates(page)), "Built without NEXT_PUBLIC_GEOAPIFY_API_KEY");

  await tap(page, content.places.pickupMap, OUTSIDE);
  await expect(page.getByText(d.outsideBoth)).toBeVisible();

  await page.getByRole("combobox", { name: b.dates.pickupLocation }).fill("My cousin's house");
  await expect(page.getByText(d.noPin)).toBeVisible();

  await page.getByRole("button", { name: b.common.continue }).click();
  const summary = page.getByRole("region", { name: b.summary.title });
  await expect(summary).toContainText(d.summaryArranged);
  await expect(summary).toContainText(formatCurrency(3600));
  await expect(summary).not.toContainText(d.summaryDelivery("Puerto Princesa City"));
});

test("staff change an area's fees in the Website editor, and the booking form uses them", async ({ page }) => {
  const t = content.admin.website.delivery;
  await loginAs(page);
  await visit(page, "/admin/website");
  await page.getByRole("tab", { name: content.admin.website.deliveryTab }).click();
  const table = page.getByRole("region", { name: t.title });
  await expect(table.getByRole("row", { name: /Puerto Princesa City/ })).toContainText(formatCurrency(300));

  await table.getByRole("button", { name: `${t.change} Puerto Princesa City` }).click();
  const dialog = page.getByRole("dialog", { name: t.modalTitle("Puerto Princesa City") });
  await dialog.getByLabel(t.deliveryLabel).fill("350");
  await dialog.getByRole("button", { name: content.admin.common.save }).click();
  await expect(table.getByRole("row", { name: /Puerto Princesa City/ })).toContainText(formatCurrency(350));

  test.skip(!(await openDates(page)), "Built without NEXT_PUBLIC_GEOAPIFY_API_KEY");
  await expect(page.getByText(d.bothNote("Puerto Princesa City", formatCurrency(350), formatCurrency(300)))).toBeVisible();
});
