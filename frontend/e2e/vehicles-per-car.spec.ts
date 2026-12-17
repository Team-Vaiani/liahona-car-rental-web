import { expect, test } from "./test";
import { content } from "../src/content";
import { CATALOG_PAGE_SIZE, VEHICLE_CATEGORIES } from "../src/lib/constants";
import { seedVehicles } from "./fixtures/vehicles";
import { expectNoA11yViolations, visit } from "./helpers";

test("the catalog lists every car on its own card, with its type and seats", async ({ page }) => {
  await visit(page, "/vehicles");
  await expect(page.getByRole("status")).toHaveText(content.vehicles.resultCount(seedVehicles.length));
  const cards = page.getByRole("article");
  await expect(cards).toHaveCount(Math.min(CATALOG_PAGE_SIZE, seedVehicles.length));
  const vios = cards.filter({ has: page.getByRole("heading", { name: "Toyota Vios", exact: true }) });
  await expect(vios).toContainText(content.vehicleCard.type("sedan"));
  await expect(vios).toContainText(content.vehicleCard.seats(5));
  // The old type pages are gone from the list.
  await expect(page.getByRole("heading", { name: "Sedan", exact: true })).toHaveCount(0);
});

test("the type filter offers every type, and picking one lists that type's cars", async ({ page }) => {
  await visit(page, "/vehicles");
  const filter = page.getByLabel(content.vehicles.filters.category);
  const options = await filter.locator("option").allTextContents();
  for (const category of VEHICLE_CATEGORIES) expect(options).toContain(content.enums.vehicleCategory[category]);

  await filter.selectOption("pickup");
  await expect(page.getByRole("article")).toHaveCount(2);
  await expect(page.getByRole("heading", { name: "Toyota Hilux" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Nissan Navara" })).toBeVisible();
});

test("a car's page shows its type and the most it seats", async ({ page }) => {
  await visit(page, "/vehicles/toyota-avanza");
  await expect(page.getByRole("heading", { level: 1, name: "Toyota Avanza" })).toBeVisible();
  await expect(page.getByText(content.vehicleCard.type("mpv"), { exact: true })).toBeVisible();
  await expect(page.getByText(content.vehicleDetail.upTo(8))).toBeVisible();
  await expectNoA11yViolations(page);
});

test("an old link to a type's page opens the list of that type's cars", async ({ page }) => {
  await visit(page, "/vehicles/sedan");
  await expect(page).toHaveURL(/\/vehicles\?category=sedan/);
  await expect(page.getByRole("article")).toHaveCount(4);
});
