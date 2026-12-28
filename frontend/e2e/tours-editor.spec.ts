import { expect, test, type Page } from "./test";
import { content } from "../src/content";
import { journeyLegs } from "../src/features/tours/compass/legs";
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

/** Scrolls the Tours page's compass to a tour, `into` screens after the star starts turning to it. */
async function scrollJourney(page: Page, tour: number, into: number) {
  const { legs } = journeyLegs([10, 1, 1, 1]);
  await page.evaluate((screens) => window.scrollTo(0, screens * window.innerHeight), legs[tour].start + into);
}

test("scrolling the Tours page points the compass to each tour, opens its photo and ends at the list", async ({ page }) => {
  await visit(page, "/tours");
  const panel = (name: string) => page.locator('[data-part="panel"]').filter({ hasText: name });
  await expect(panel("El Nido")).toBeHidden();
  await scrollJourney(page, 1, 0.4);
  await expect(panel("El Nido")).toBeVisible();
  await expect(panel("El Nido")).toContainText(site.compass.where(site.compass.direction(24, "north-northeast"), 175));
  const photo = page.locator('[data-part="view"]').nth(1);
  await expect(photo).toBeHidden();
  await scrollJourney(page, 1, 1.6);
  await expect(photo).toBeVisible();
  await scrollJourney(page, 3, 0.4);
  await expect(panel("Balabac")).toContainText("southwest");

  // The link at the top skips all of it.
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.getByRole("link", { name: site.compass.skip }).click();
  await expect(page.getByRole("heading", { name: site.listTitle })).toBeInViewport();
});

test("the Tours page plays by itself until the visitor scrolls, and Autoplay starts it again", async ({ page }) => {
  await visit(page, "/tours");
  const controls = page.getByRole("group", { name: site.compass.controls });
  const autoplay = controls.getByRole("button", { name: site.compass.autoplay });
  const scrolled = () => page.evaluate(() => window.scrollY / window.innerHeight);
  await expect(autoplay).toHaveAttribute("aria-pressed", "true");
  await expect.poll(scrolled, { timeout: 15_000 }).toBeGreaterThan(0.5);

  await page.mouse.move(400, 300);
  await page.mouse.wheel(0, 200);
  await expect(autoplay).toHaveAttribute("aria-pressed", "false");
  const rest = await scrolled();
  await page.waitForTimeout(1000);
  expect(Math.abs((await scrolled()) - rest)).toBeLessThan(0.3);

  await autoplay.click();
  await expect.poll(scrolled).toBeGreaterThan(rest + 0.5);
});

test("in manual mode, Keep Scrolling stays on screen through the compass and leads to the list", async ({ page }) => {
  await visit(page, "/tours");
  const controls = page.getByRole("group", { name: site.compass.controls });
  await controls.getByRole("button", { name: site.compass.manual }).click();
  await controls.getByRole("button", { name: site.compass.start }).click();
  await expect(page.locator('[data-part="panel"]').filter({ hasText: "City Tour" })).toBeVisible();
  const more = controls.getByRole("button", { name: site.compass.more });
  await expect(more).toBeInViewport();
  const { stops } = journeyLegs([10, 1, 1, 1]);
  await page.evaluate((screens) => window.scrollTo(0, screens * window.innerHeight), stops[stops.length - 1] + 0.1);
  await expect(more).toBeInViewport();
  await more.click();
  await expect(page.getByRole("heading", { name: site.listTitle })).toBeInViewport();
  // Gone with the compass: out of sight above, or behind the header.
  const bottomOf = (selector: string) => page.locator(selector).first().evaluate((el) => el.getBoundingClientRect().bottom);
  await expect.poll(async () => (await bottomOf('[data-part="controls"]')) <= (await bottomOf("header"))).toBe(true);
});

test("with reduced motion the Tours page goes from its headline straight to the list", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await visit(page, "/tours");
  const top = await page.getByRole("heading", { name: site.listTitle }).evaluate((el) => el.getBoundingClientRect().top / window.innerHeight);
  expect(top).toBeLessThan(1.3);
});

test("the home page's compass goes to a tour and stays on it", async ({ page }) => {
  await visit(page, "/");
  const compass = page.getByRole("group", { name: site.compass.label });
  await compass.getByRole("button", { name: "Balabac" }).click();
  await expect(compass.getByRole("img", { name: /Balabac/ })).toBeVisible();
  await expect(compass.getByText("224° southwest of Puerto Princesa")).toBeVisible();
  await expect(compass.getByRole("button", { name: site.compass.play })).toBeVisible();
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
