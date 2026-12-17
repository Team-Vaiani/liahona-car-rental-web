import { expect, test } from "./test";
import { content } from "../src/content";
import { AIRPORT, drag, fakeMaps, fullText, pinOf, PLACES, STREET_ADDRESS, tap } from "./fake-maps";
import { expectNoA11yViolations, visit } from "./helpers";

/**
 * Place suggestions and the map in the location fields, with the map services replaced by stand-ins
 * (./fake-maps.ts). They only run when the site was built with NEXT_PUBLIC_GEOAPIFY_API_KEY (any
 * value); without it the fields are plain text boxes.
 */

test.beforeEach(async ({ page }) => {
  await fakeMaps(page);
});

test("home search: typing suggests places, and the keyboard picks one", async ({ page }) => {
  await visit(page, "/");
  const field = page.getByRole("combobox", { name: content.quickSearch.pickupLocation });
  test.skip((await field.count()) === 0, "Built without NEXT_PUBLIC_GEOAPIFY_API_KEY");

  await field.fill("Mactan");
  const list = page.getByRole("listbox", { name: content.places.listLabel });
  await expect(list.getByRole("option")).toHaveCount(2);
  await expect(page.getByText(content.places.poweredBy)).toBeVisible();
  // Only the search box: the rest of the home page is checked in accessibility.spec.ts.
  await expectNoA11yViolations(page, [], "section[aria-labelledby='quick-search-heading']");

  await field.press("ArrowDown");
  await expect(list.getByRole("option", { name: new RegExp(AIRPORT.main) })).toHaveAttribute("aria-selected", "true");
  await field.press("Enter");
  await expect(field).toHaveValue(fullText(AIRPORT));
  await expect(list).toBeHidden();
  // The map's pin moves to the chosen place.
  await expect.poll(() => pinOf(page, content.places.pickupMap)).toEqual(AIRPORT.position);

  await page.getByRole("button", { name: content.quickSearch.submit }).click();
  await expect(page).toHaveURL(/pickupLocation=Mactan-Cebu/);
});

test("Escape closes the suggestions, and free text still works", async ({ page }) => {
  await visit(page, "/");
  const field = page.getByRole("combobox", { name: content.quickSearch.pickupLocation });
  test.skip((await field.count()) === 0, "Built without NEXT_PUBLIC_GEOAPIFY_API_KEY");

  await field.fill("Palawan");
  const list = page.getByRole("listbox", { name: content.places.listLabel });
  await expect(list.getByRole("option")).toHaveCount(1);
  await field.press("Escape");
  await expect(list).toBeHidden();
  await expect(field).toHaveValue("Palawan");

  // A pasted Google Maps link is not looked up.
  await field.fill("https://maps.app.goo.gl/abc123");
  await page.waitForTimeout(600);
  await expect(list).toBeHidden();
});

test("booking step 1: a click on a suggestion fills the return location", async ({ page }) => {
  await visit(page, "/book/dates");
  const pickup = page.getByRole("combobox", { name: content.booking.dates.pickupLocation });
  test.skip((await pickup.count()) === 0, "Built without NEXT_PUBLIC_GEOAPIFY_API_KEY");

  await page.getByLabel(content.booking.dates.differentReturn).check();
  const returnField = page.getByRole("combobox", { name: content.booking.dates.returnLocation });
  await returnField.fill("terminal");
  await page.getByRole("option", { name: /Mactan Terminal 2/ }).click();
  await expect(returnField).toHaveValue(fullText(PLACES[1]));
  await expect(returnField).toBeFocused();
});

test("booking step 1: tapping the map or dragging the pin fills the field with that spot", async ({ page }) => {
  await visit(page, "/book/dates");
  const pickup = page.getByRole("combobox", { name: content.booking.dates.pickupLocation });
  test.skip((await pickup.count()) === 0, "Built without NEXT_PUBLIC_GEOAPIFY_API_KEY");
  const mapLabel = content.places.pickupMap;
  await expect(page.getByRole("region", { name: mapLabel })).toBeVisible();
  await expect(page.getByText(content.places.mapHint)).toBeVisible();

  // A tap: the nearest address.
  const spot = { lat: 10.7, lng: 122.56 };
  await tap(page, mapLabel, spot);
  await expect(pickup).toHaveValue(STREET_ADDRESS);
  expect(await pinOf(page, mapLabel)).toEqual(spot);

  // Dragging the pin somewhere else.
  const other = { lat: 10.71, lng: 122.57 };
  await pickup.fill("typed over");
  // Typing takes the pin away: it no longer matches the text.
  await expect.poll(() => pinOf(page, mapLabel)).toBeNull();
  await tap(page, mapLabel, spot);
  await drag(page, mapLabel, other);
  await expect.poll(() => pinOf(page, mapLabel)).toEqual(other);
  await expect(pickup).toHaveValue(STREET_ADDRESS);

  // The form keeps the map's choice.
  await page.getByRole("button", { name: content.booking.common.continue }).click();
  await expect(page).toHaveURL(/\/book\/vehicle/);
});
