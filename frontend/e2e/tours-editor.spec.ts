import { expect, test, type Page } from "./test";
import { content } from "../src/content";
import { runSql } from "./db";
import { expectNoA11yViolations, loginAs, SAMPLE_PHOTO_BUFFER, visit } from "./helpers";

/**
 * The tours: the Tours page, its buttons into the contact form, and Admin → Website editor → Tours, where staff
 * change them.
 */

const site = content.tours;
const w = content.admin.website;
const t = w.tours;
const f = t.form;

async function openTours(page: Page) {
  await loginAs(page);
  await visit(page, "/admin/website");
  await page.getByRole("tab", { name: w.toursTab, exact: true }).click();
  const panel = page.getByRole("tabpanel", { name: w.toursTab, exact: true });
  await expect(panel.getByRole("heading", { name: t.title })).toBeVisible();
  return panel;
}

test("the Tours page lists the four tours, and a tour's button starts the contact form with it", async ({ page }) => {
  await visit(page, "/tours");
  await expect(page.getByRole("article")).toHaveCount(4);
  const city = page.getByRole("article").filter({ has: page.getByRole("heading", { name: "City Tour" }) });
  await expect(city.getByRole("list", { name: site.stopsLabel("City Tour") }).getByRole("listitem")).toHaveCount(10);
  await expect(city.getByText(site.noPrice)).toBeVisible();
  await page.getByRole("link", { name: site.askLabel("El Nido, Palawan") }).click();
  await expect(page).toHaveURL(/\/contact\?tour=el-nido$/);
  await expect(page.getByRole("textbox", { name: content.contact.form.message })).toHaveValue(site.contactMessageFor("El Nido, Palawan"));
  // A tour that is not listed starts a general tour request.
  await visit(page, "/contact?tour=no-such-tour");
  await expect(page.getByRole("textbox", { name: content.contact.form.message })).toHaveValue(site.contactMessage);
});

test("on a phone the city tour's places are a carousel", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await visit(page, "/tours");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  const city = page.getByRole("group", { name: site.stopsLabel("City Tour") });
  await city.getByRole("button", { name: site.carousel.pause }).click();
  await expect(city.getByText(site.carousel.position(1, 10))).toBeVisible();
  await city.getByRole("button", { name: site.carousel.next }).click();
  await expect(city.getByText(site.carousel.position(2, 10))).toBeVisible();
  // Round to the last place and back.
  for (let i = 0; i < 2; i++) await city.getByRole("button", { name: site.carousel.previous }).click();
  await expect(city.getByText(site.carousel.position(10, 10))).toBeVisible();
  await expectNoA11yViolations(page);
});

test("staff change a tour's price and places, and the Tours page shows them", async ({ page }) => {
  const panel = await openTours(page);
  await expect(panel.getByRole("listitem")).toHaveCount(4);
  await expectNoA11yViolations(page);

  await panel.getByRole("button", { name: t.editLabel("Balabac, Palawan") }).click();
  await expect(panel.getByRole("button", { name: w.save })).toBeDisabled();
  await panel.getByRole("textbox", { name: f.price }).fill("free");
  await panel.getByRole("button", { name: w.save }).click();
  await expect(panel.getByText(f.priceInvalid)).toBeVisible();
  await panel.getByRole("textbox", { name: f.price }).fill("12500");
  await panel.getByRole("textbox", { name: f.unit }).fill("per person");
  await panel.getByRole("button", { name: f.addStop }).click();
  await panel.getByRole("textbox", { name: f.stopName }).fill("Onuk Island");
  await expectNoA11yViolations(page);
  await panel.getByRole("button", { name: w.save }).click();
  await expect(page.getByText(f.saved).first()).toBeVisible();

  await visit(page, "/tours");
  const card = page.getByRole("article").filter({ has: page.getByRole("heading", { name: "Balabac, Palawan" }) });
  await expect(card).toContainText("12,500");
  await expect(card).toContainText("per person");
  await expect(card.getByRole("listitem").filter({ hasText: "Onuk Island" })).toBeVisible();
});

test("staff add a tour with a photo, move it, hide it and delete it", async ({ page }) => {
  const panel = await openTours(page);
  await panel.getByRole("button", { name: t.add }).click();
  await panel.getByRole("textbox", { name: f.name }).fill("Coron");
  await panel.getByLabel(f.photo, { exact: true }).setInputFiles({ name: "coron.png", mimeType: "image/png", buffer: SAMPLE_PHOTO_BUFFER });
  await expect(panel.getByRole("button", { name: w.photo.replace })).toBeVisible();
  await panel.getByRole("checkbox", { name: f.published }).check();
  await panel.getByRole("button", { name: w.save }).click();
  await expect(page.getByText(f.added).first()).toBeVisible();
  const [row] = await runSql<{ slug: string; kind: string; photos: { file: { path: string } }[] }>(
    `select slug, kind, photos from public.trips where name = 'Coron'`,
  );
  expect(row).toMatchObject({ slug: "coron", kind: "tours" });
  expect(row.photos[0].file.path).toMatch(/^tours\//);

  await panel.getByRole("button", { name: f.back }).click();
  await panel.getByRole("button", { name: t.moveUp("Coron") }).click();
  await expect(page.getByText(t.moved).first()).toBeVisible();
  await expect(panel.getByRole("listitem").nth(3)).toContainText("Coron");

  await panel.getByRole("button", { name: t.editLabel("Coron") }).click();
  await panel.getByRole("checkbox", { name: f.published }).uncheck();
  await panel.getByRole("button", { name: w.save }).click();
  await expect(page.getByText(f.saved).first()).toBeVisible();
  await page.request.get("/tours").then(async (response) => expect(await response.text()).not.toContain("Coron"));

  await panel.getByRole("button", { name: f.back }).click();
  await panel.getByRole("button", { name: t.deleteLabel("Coron") }).click();
  await page.getByRole("alertdialog").or(page.getByRole("dialog")).getByRole("button", { name: t.delete, exact: true }).click();
  await expect(page.getByText(t.deleted).first()).toBeVisible();
  await expect(panel.getByRole("listitem")).toHaveCount(4);
});
