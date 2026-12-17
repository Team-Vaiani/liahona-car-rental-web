import { expect, test, type Page } from "./test";
import { content } from "../src/content";
import { runSql } from "./db";
import { expectNoA11yViolations, loginAs, SAMPLE_PHOTO_BUFFER, visit } from "./helpers";

/**
 * Admin → Website editor → Vehicles: staff add, change and delete the cars, and the website shows the
 * change as soon as they save. Also the formatted description on Tours & transfers.
 */

const w = content.admin.website;
const t = w.vehicles;
const f = t.form;

/** Every row on the Vehicles tab: the 21 cars, plus the 6 old vehicle types the per-car migration set to Inactive. */
const ROWS = 27;

/** Replaces a formatted-text field's text by typing, as a person would. */
async function typeInto(page: Page, field: ReturnType<Page["getByRole"]>, text: string) {
  await field.click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.press("Delete");
  await page.keyboard.type(text);
}

async function openSaved(page: Page, path: string) {
  await page.goto(path);
  await expect(page.locator("[data-splash]")).toHaveCount(0, { timeout: 15_000 });
}

async function openVehicles(page: Page, signIn = true) {
  if (signIn) await loginAs(page);
  await visit(page, "/admin/website");
  await page.getByRole("tab", { name: w.vehiclesTab }).click();
  const panel = page.getByRole("tabpanel", { name: w.vehiclesTab });
  await expect(panel.getByRole("heading", { name: t.title })).toBeVisible();
  return panel;
}

test("staff change a vehicle's rate, seats, details and description, and its page shows them", async ({ page }) => {
  const panel = await openVehicles(page);
  await expect(panel.getByRole("listitem")).toHaveCount(ROWS);
  await expectNoA11yViolations(page);

  await panel.getByRole("button", { name: t.editLabel("Toyota Vios"), exact: true }).click();
  await expect(panel.getByRole("heading", { level: 2, name: "Toyota Vios", exact: true })).toBeVisible();
  await expect(panel.getByRole("button", { name: w.save })).toBeDisabled();
  await panel.getByRole("textbox", { name: f.price }).fill("1950");
  await panel.getByRole("textbox", { name: f.seats }).fill("4");
  await panel.getByRole("button", { name: f.addDetail }).click();
  await panel.getByRole("textbox", { name: f.detailLabel }).fill("Transmission");
  await panel.getByRole("textbox", { name: f.detailValue }).fill("Automatic");
  await typeInto(page, panel.getByRole("textbox", { name: f.descriptionTitle }), "Easy to park and light on fuel.");
  await expect(panel.getByText(w.unsaved)).toBeVisible();
  await expectNoA11yViolations(page);
  await panel.getByRole("button", { name: w.save }).click();
  await expect(page.getByText(f.saved).first()).toBeVisible();

  const [row] = await runSql<{ price_per_day: number; seats: number; details: unknown }>(
    `select price_per_day, seats, details from public.vehicles where slug = 'toyota-vios'`,
  );
  expect(row).toEqual({ price_per_day: 1950, seats: 4, details: [{ label: "Transmission", value: "Automatic" }] });

  await openSaved(page, "/vehicles/toyota-vios");
  await expect(page.getByText("Easy to park and light on fuel.")).toBeVisible();
  await expect(page.getByText("Automatic")).toBeVisible();
  await expect(page.getByText(content.vehicleDetail.upTo(4))).toBeVisible();
  await expect(page.getByRole("complementary")).toContainText("1,950");
});

test("staff add a vehicle with a photo, then delete it; a vehicle with bookings cannot be deleted", async ({ page }) => {
  const panel = await openVehicles(page);
  await panel.getByRole("button", { name: t.add }).click();
  await panel.getByRole("textbox", { name: f.name }).fill("Luxury van");
  await expect(panel.getByRole("textbox", { name: f.slug })).toHaveValue("luxury-van");
  await panel.getByRole("combobox", { name: f.category }).selectOption("van");
  await panel.getByRole("textbox", { name: f.seats }).fill("12");
  await panel.getByRole("textbox", { name: f.price }).fill("6000");
  await panel.getByRole("radio", { name: f.statuses.available }).check();
  await panel.getByLabel(f.addPhotos).setInputFiles({ name: "van.png", mimeType: "image/png", buffer: SAMPLE_PHOTO_BUFFER });
  await expect(panel.getByText(f.cardPhoto)).toBeVisible();
  await panel.getByRole("textbox", { name: f.alt }).fill("The luxury van from the side");
  await panel.getByRole("button", { name: w.save }).click();
  await expect(page.getByText(f.added).first()).toBeVisible();

  const [row] = await runSql<{ src: string }>(`select images -> 0 ->> 'src' as src from public.vehicles where slug = 'luxury-van'`);
  expect(row.src).toMatch(/\/site-images\/vehicles\/.+\.png$/);

  await openSaved(page, "/vehicles/luxury-van");
  await expect(page.getByRole("heading", { level: 1, name: "Luxury van" })).toBeVisible();
  await expect(page.getByRole("img", { name: "The luxury van from the side" })).toBeVisible();

  const list = await openVehicles(page, false);
  await list.getByRole("button", { name: t.deleteLabel("Luxury van") }).click();
  await page.getByRole("dialog").getByRole("button", { name: t.delete }).click();
  await expect(page.getByText(t.deleted).first()).toBeVisible();
  await expect(list.getByRole("listitem")).toHaveCount(ROWS);

  // The demo bookings use the SUV: it stays, and staff are told to set it to Inactive instead.
  const [suv] = await runSql<{ count: number }>(
    `select count(*)::int as count from public.bookings b join public.vehicles v on v.id = b.vehicle_id where v.slug = 'suv'`,
  );
  test.skip(suv.count === 0, "The demo data has no SUV bookings");
  await list.getByRole("button", { name: t.deleteLabel("SUV") }).click();
  await page.getByRole("dialog").getByRole("button", { name: t.delete }).click();
  await expect(page.getByText(t.inUse).first()).toBeVisible();
  await expect(list.getByRole("listitem")).toHaveCount(ROWS);
});

test("a trip's formatted description shows at the top of its write-up", async ({ page }) => {
  await loginAs(page);
  await visit(page, "/admin/website");
  await page.getByRole("tab", { name: w.tripsTab }).click();
  const panel = page.getByRole("tabpanel", { name: w.tripsTab });
  await panel.getByRole("button", { name: w.trips.editLabel("City Tour"), exact: true }).click();
  await typeInto(page, panel.getByRole("textbox", { name: w.trips.form.description }), "A full day around the city's heritage sites.");
  await panel.getByRole("button", { name: w.save }).click();
  await expect(page.getByText(w.trips.form.saved).first()).toBeVisible();

  await openSaved(page, "/special-offers/city-tour");
  await expect(page.getByText("A full day around the city's heritage sites.")).toBeVisible();
});
