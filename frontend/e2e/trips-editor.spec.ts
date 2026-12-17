import { expect, test, type Page } from "./test";
import { content } from "../src/content";
import { runSql } from "./db";
import { expectNoA11yViolations, loginAs, SAMPLE_PHOTO_BUFFER, visit } from "./helpers";

/**
 * Admin → Website editor → Tours & transfers: staff change the trips on the Tours & Transfers pages, and the
 * website shows the change as soon as they save (the pages are refreshed, src/app/api/site-content/revalidate).
 */

const w = content.admin.website;
const t = w.trips;
const f = t.form;

/** Opens a public page after a save, waiting for the page itself (see website-editor.spec.ts). */
async function openSaved(page: Page, path: string) {
  await page.goto(path);
  await expect(page.locator("[data-splash]")).toHaveCount(0, { timeout: 15_000 });
}

async function openTrips(page: Page, signIn = true) {
  if (signIn) await loginAs(page);
  await visit(page, "/admin/website");
  await page.getByRole("tab", { name: w.tripsTab }).click();
  const panel = page.getByRole("tabpanel", { name: w.tripsTab });
  await expect(panel.getByRole("heading", { name: t.title })).toBeVisible();
  return panel;
}

test("the trips start as they were, and staff change one's text, which its page shows", async ({ page }) => {
  const panel = await openTrips(page);
  await expect(panel.getByRole("listitem")).toHaveCount(8);
  await expectNoA11yViolations(page);

  await panel.getByRole("button", { name: t.editLabel("City Tour"), exact: true }).click();
  await expect(panel.getByRole("heading", { level: 2, name: "City Tour", exact: true })).toBeVisible();
  await expect(panel.getByRole("button", { name: w.save })).toBeDisabled();
  await panel.getByRole("textbox", { name: f.tagline }).fill("Heritage, food and landmarks in a day");
  await panel.getByRole("textbox", { name: f.price }).fill("9500");
  await panel.getByRole("button", { name: f.addSection }).click();
  const section = panel.getByRole("listitem").filter({ has: page.getByRole("heading", { name: f.section(1) }) });
  await section.getByRole("textbox", { name: f.sectionHeading }).fill("Where we go");
  await section.getByRole("textbox", { name: f.sectionBody, exact: true }).fill("Jaro Cathedral first.\n\nThen Molo Church.");
  await section.getByRole("textbox", { name: f.sectionBullets }).fill("Calle Real\nEsplanade");
  await expect(panel.getByText(w.unsaved)).toBeVisible();
  await expectNoA11yViolations(page);
  await panel.getByRole("button", { name: w.save }).click();
  await expect(page.getByText(f.saved).first()).toBeVisible();

  await openSaved(page, "/special-offers/city-tour");
  await expect(page.getByText("Heritage, food and landmarks in a day")).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: "Where we go" })).toBeVisible();
  await expect(page.getByText("Then Molo Church.")).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: "Esplanade" })).toBeVisible();
  await expect(page.getByRole("complementary")).toContainText("9,500");
});

test("staff add a trip with a photo, hide it, move it and delete it", async ({ page }) => {
  const panel = await openTrips(page);
  await panel.getByRole("button", { name: t.add }).click();
  await panel.getByRole("textbox", { name: f.name }).fill("Iloilo City to Antique");
  await expect(panel.getByRole("textbox", { name: f.slug })).toHaveValue("iloilo-city-to-antique");
  await panel.getByRole("textbox", { name: f.price }).fill("8000");
  await panel.getByLabel(f.addPhotos).setInputFiles({ name: "antique.png", mimeType: "image/png", buffer: SAMPLE_PHOTO_BUFFER });
  await expect(panel.getByText(f.cardPhoto)).toBeVisible();
  await panel.getByRole("textbox", { name: f.alt }).fill("A beach in Antique");
  await panel.getByRole("checkbox", { name: f.published }).check();
  await panel.getByRole("button", { name: w.save }).click();
  await expect(page.getByText(f.added).first()).toBeVisible();

  const [row] = await runSql<{ path: string }>(`select photos -> 0 -> 'file' ->> 'path' as path from public.trips where slug = 'iloilo-city-to-antique'`);
  expect(row.path).toMatch(/^trips\/.+\.png$/);

  await openSaved(page, "/special-offers");
  const transfers = page.getByRole("region", { name: content.specialOffers.priceLists[0].title });
  await expect(transfers.getByRole("link", { name: /Iloilo City to Antique/ })).toBeVisible();
  await openSaved(page, "/special-offers/iloilo-city-to-antique");
  await expect(page.getByRole("img", { name: "A beach in Antique" })).toBeVisible();

  // Up its list, then hidden: the page lists it no more.
  const list = await openTrips(page, false);
  await list.getByRole("button", { name: t.moveUp("Iloilo City to Antique") }).click();
  await expect(page.getByText(t.moved).first()).toBeVisible();
  await list.getByRole("switch", { name: t.showSwitch("Iloilo City to Antique") }).click();
  await expect(page.getByText(t.hiddenToast).first()).toBeVisible();
  const order = await runSql<{ slug: string }>(`select slug from public.trips where kind = 'transfers' order by sort_order`);
  expect(order.map((trip) => trip.slug).slice(-2)).toEqual(["iloilo-city-to-antique", "iloilo-city-to-bancal-port"]);
  await openSaved(page, "/special-offers");
  await expect(page.getByRole("link", { name: /Iloilo City to Antique/ })).toHaveCount(0);

  const again = await openTrips(page, false);
  await again.getByRole("button", { name: t.deleteLabel("Iloilo City to Antique") }).click();
  await page.getByRole("dialog").getByRole("button", { name: t.delete }).click();
  await expect(page.getByText(t.deleted).first()).toBeVisible();
  await expect(again.getByRole("listitem")).toHaveCount(8);
});
