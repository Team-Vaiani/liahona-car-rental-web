import QRCode from "qrcode";
import { expect, test, type Page } from "./test";
import { content } from "../src/content";
import { seedBookings } from "./fixtures/bookings";
import { seedReviews } from "./fixtures/reviews";
import { runSql } from "./db";
import { expectNoA11yViolations, loginAs, pageAlerts, visit } from "./helpers";

const t = content.reviews.form;
const admin = content.admin.reviews;
const home = content.home.reviews;

const VALID_REFERENCE = seedBookings[0].reference;
const shownSeed = seedReviews.filter((review) => review.published);
const hiddenSeed = seedReviews.filter((review) => !review.published);

const h1 = (page: Page, name: string) => page.getByRole("heading", { level: 1, name });
const homeReviews = (page: Page) => page.getByRole("region", { name: home.title });

async function fillValidForm(page: Page, comment: string, reference: string | null = VALID_REFERENCE) {
  // The "Powered by" screen covers a fresh page for a moment, and the forced click below would land on it.
  await expect(page.locator("[data-splash]")).toHaveCount(0, { timeout: 15_000 });
  await page.getByLabel(t.name).fill("Rosalinda Fuentes");
  await page.getByRole("radio", { name: content.ui.rating.option(4) }).check({ force: true });
  await page.getByRole("textbox", { name: new RegExp(`^${t.comment}`) }).fill(comment);
  if (reference !== null) await page.getByLabel(t.reference).fill(reference);
}

test.describe("the review form", () => {
  test("is linked from the footer", async ({ page }) => {
    await visit(page, "/");
    await page.getByRole("contentinfo").getByRole("link", { name: "Leave a Review" }).click();
    await expect(page).toHaveURL(/\/review$/);
    await expect(h1(page, content.reviews.title)).toBeVisible();
  });

  test("an empty form shows every validation message and sends nothing", async ({ page }) => {
    await visit(page, "/review");
    await page.getByRole("button", { name: t.submit }).click();
    const alerts = pageAlerts(page);
    // Name, stars and comment. The booking reference is optional.
    await expect(alerts).toHaveCount(3);
    await expect(alerts.filter({ hasText: content.validation.rating })).toHaveCount(1);
    await expect(alerts.filter({ hasText: content.validation.messageTooShort })).toHaveCount(1);
    await expect(page.getByText(t.successTitle)).toHaveCount(0);
  });

  test("the stars work with the arrow keys and are announced as radio buttons", async ({ page }) => {
    await visit(page, "/review");
    const group = page.getByRole("group", { name: new RegExp(`^${t.rating}`) });
    await expect(group.getByRole("radio")).toHaveCount(5);
    await page.getByRole("radio", { name: content.ui.rating.option(1) }).focus();
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    await expect(page.getByRole("radio", { name: content.ui.rating.option(3) })).toBeChecked();
  });

  test("a booking reference that does not exist is rejected beside its field", async ({ page }) => {
    await visit(page, "/review");
    await fillValidForm(page, "This review should not be saved.", "RC-NOPE99");
    await page.getByRole("button", { name: t.submit }).click();
    await expect(pageAlerts(page).filter({ hasText: t.unknownReference })).toBeVisible();
    await expect(page.getByLabel(t.reference)).toHaveAttribute("aria-invalid", "true");
    await expect(page.getByText(t.successTitle)).toHaveCount(0);
  });

  test("anyone can send a review without a booking reference, and staff see it was not given", async ({ page }) => {
    const comment = "Rented for a weekend and everything went well.";
    await visit(page, "/review");
    await fillValidForm(page, comment, null);
    await page.getByRole("button", { name: t.submit }).click();
    await expect(page.getByText(t.successTitle)).toBeVisible();
    const [saved] = await runSql<{ booking_reference: string | null; published: boolean }>(
      `select booking_reference, published from public.reviews where comment = '${comment}'`,
    );
    expect(saved).toEqual({ booking_reference: null, published: false });

    await loginAs(page);
    await visit(page, "/admin/reviews");
    await expect(page.getByRole("row", { name: new RegExp(comment) })).toContainText(admin.noReference);
  });

  test("a server failure shows the error message and keeps what was typed", async ({ page }) => {
    await visit(page, "/review");
    await page.route("**/rest/v1/rpc/submit_review", (route) => route.fulfill({ status: 503, body: "{}" }));
    await fillValidForm(page, "Please fail this one");
    await page.getByRole("button", { name: t.submit }).click();
    await expect(page.getByText(t.errorTitle)).toBeVisible();
    await expect(page.getByLabel(t.name)).toHaveValue("Rosalinda Fuentes");
  });
});

test.describe("what the public sees", () => {
  test("the home page reviews section has a button that opens the review form", async ({ page }) => {
    // Shown right away, before the reviews have loaded, and it works from the keyboard.
    await page.goto("/");
    const button = homeReviews(page).getByRole("link", { name: home.write });
    await expect(button).toBeVisible();
    await page.waitForLoadState("networkidle");
    await button.focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/review$/);
    await expect(h1(page, content.reviews.title)).toBeVisible();
  });

  test("only the reviews staff chose to show", async ({ page }) => {
    await visit(page, "/");
    const section = homeReviews(page);
    // The home page is a pile with one readable card; /reviews lists them all.
    await expect(section.getByRole("figure")).toHaveCount(1);
    for (const review of hiddenSeed) await expect(page.getByText(review.comment)).toHaveCount(0);
    await expect(section.getByRole("img", { name: content.ui.rating.stars(5) }).first()).toBeVisible();
    await visit(page, "/reviews");
    for (const review of shownSeed) await expect(page.getByText(review.comment)).toBeVisible();
    for (const review of hiddenSeed) await expect(page.getByText(review.comment)).toHaveCount(0);
    // The booking reference is private.
    await expect(page.getByText(shownSeed[0].bookingReference!)).toHaveCount(0);
  });
});

test.describe("staff", () => {
  test("a new review is private until staff switch it on, and switching it off hides it again", async ({ page }) => {
    const comment = "The driver was on time and the car was clean.";
    await visit(page, "/review");
    await fillValidForm(page, comment);
    await page.getByRole("button", { name: t.submit }).click();
    await expect(page.getByText(t.successTitle)).toBeVisible();

    // Private: not on the website yet.
    await visit(page, "/");
    await expect(homeReviews(page).getByRole("figure")).toHaveCount(1);
    await expect(page.getByText(comment)).toHaveCount(0);

    await loginAs(page);
    await visit(page, "/admin/reviews");
    await expect(h1(page, admin.title)).toBeVisible();
    const row = page.getByRole("row", { name: new RegExp(comment) });
    const toggle = row.getByRole("switch", { name: admin.showSwitch("Rosalinda Fuentes") });
    await expect(toggle).not.toBeChecked();
    await expect(row).toContainText(VALID_REFERENCE);

    await toggle.click();
    await expect(toggle).toBeChecked();
    await visit(page, "/");
    await expect(homeReviews(page).getByText(comment)).toBeVisible();

    await visit(page, "/admin/reviews");
    const again = page.getByRole("row", { name: new RegExp(comment) }).getByRole("switch");
    await again.click();
    await expect(again).not.toBeChecked();
    await visit(page, "/");
    await expect(homeReviews(page).getByRole("figure")).toHaveCount(1);
    await expect(page.getByText(comment)).toHaveCount(0);
  });

  test("the switch works with the keyboard", async ({ page }) => {
    await loginAs(page);
    await visit(page, "/admin/reviews");
    const first = shownSeed[0];
    const toggle = page.getByRole("switch", { name: admin.showSwitch(first.name) });
    await expect(toggle).toBeChecked();
    await toggle.focus();
    await page.keyboard.press("Space");
    await expect(toggle).not.toBeChecked();
  });

  test("the admin list shows every review, shown or not", async ({ page }) => {
    await loginAs(page);
    await visit(page, "/admin/reviews");
    await expect(page.getByRole("row")).toHaveCount(seedReviews.length + 1);
    await expect(page.getByRole("switch", { checked: true })).toHaveCount(shownSeed.length);
  });

  test("staff add a review with a photo and stars, and the home page shows it; deleting it removes it", async ({ page, browser }) => {
    const comment = "Another satisfied customer. Thank you Sir John!";
    await loginAs(page);
    await visit(page, "/admin/reviews");
    await page.getByRole("button", { name: admin.add.button }).click();
    const dialog = page.getByRole("dialog", { name: admin.add.title });

    // Name, stars and the review are required; the photo is not.
    await dialog.getByRole("button", { name: admin.add.submit }).click();
    await expect(dialog.getByText(content.validation.rating)).toBeVisible();

    await dialog.getByLabel(admin.add.photo).setInputFiles({
      name: "sir-john.png",
      mimeType: "image/png",
      buffer: await QRCode.toBuffer("Sir John and his van", { width: 600 }),
    });
    await expect(dialog.getByRole("img", { name: admin.add.previewAlt })).toBeVisible();
    await dialog.getByLabel(admin.add.name).fill("Sir John");
    await dialog.getByRole("radio", { name: content.ui.rating.option(5) }).check({ force: true });
    await dialog.getByLabel(admin.add.comment).fill(comment);
    await dialog.getByRole("button", { name: admin.add.submit }).click();
    await expect(dialog).toHaveCount(0);

    const row = page.getByRole("row", { name: new RegExp(comment) });
    await expect(row.getByRole("img", { name: admin.photoAlt("Sir John") })).toBeVisible();
    await expect(row).toContainText(admin.addedByStaff);
    await expect(row.getByRole("switch", { name: admin.showSwitch("Sir John") })).toBeChecked();
    const [saved] = await runSql<{ rating: number; booking_reference: string | null; photo_path: string | null }>(
      `select rating, booking_reference, photo_path from public.reviews where name = 'Sir John'`,
    );
    expect(saved).toEqual({ rating: 5, booking_reference: null, photo_path: expect.stringMatching(/\.jpg$/) });

    const visitor = await (await browser.newContext()).newPage();
    await visit(visitor, "/");
    await expect(homeReviews(visitor).getByText(comment)).toBeVisible();
    await expect(homeReviews(visitor).getByRole("img", { name: home.photoAlt("Sir John") })).toBeVisible();

    await row.getByRole("button", { name: admin.deleteLabel("Sir John") }).click();
    await page.getByRole("dialog").getByRole("button", { name: admin.delete }).click();
    await expect(page.getByRole("row", { name: new RegExp(comment) })).toHaveCount(0);
    await visit(visitor, "/");
    await expect(homeReviews(visitor).getByRole("figure")).toHaveCount(1);
  });
});

/** The same pages, once in each theme. */
for (const theme of ["light", "dark"] as const) {
  test.describe(`accessibility in ${theme} mode`, () => {
    test.beforeEach(async ({ page }) => {
      await page.addInitScript((chosen) => {
        if (!localStorage.getItem("car-rental-theme")) localStorage.setItem("car-rental-theme", chosen);
      }, theme);
    });

    test("review form, empty and with errors", async ({ page }) => {
      await visit(page, "/review");
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      await expectNoA11yViolations(page);
      await page.getByRole("button", { name: t.submit }).click();
      await expect(pageAlerts(page).first()).toBeVisible();
      await expectNoA11yViolations(page);
    });

    test("review form with a chosen rating, and after sending", async ({ page }) => {
      await visit(page, "/review");
      await fillValidForm(page, "Everything went well from start to finish.");
      await expectNoA11yViolations(page);
      await page.getByRole("button", { name: t.submit }).click();
      await expect(page.getByText(t.successTitle)).toBeVisible();
      await expectNoA11yViolations(page);
    });

    test("home page with the shown reviews", async ({ page }) => {
      await visit(page, "/");
      await expect(homeReviews(page).getByRole("figure")).toHaveCount(1);
      await expectNoA11yViolations(page);
    });

    test("admin review list", async ({ page }) => {
      await loginAs(page);
      await visit(page, "/admin/reviews");
      await expect(page.getByRole("row")).toHaveCount(seedReviews.length + 1);
      await expectNoA11yViolations(page);
    });
  });
}
