import { expect, test, type Page } from "./test";
import { content } from "../src/content";
import { runSql } from "./db";
import { fakeMaps, tap } from "./fake-maps";
import { expectNoA11yViolations, loginAs, SAMPLE_PHOTO_BUFFER, visit } from "./helpers";

/**
 * Admin → Website editor: staff change the public website's texts and pictures, and the website shows
 * them as soon as they save (the pages are refreshed, src/app/api/site-content/revalidate).
 */

const w = content.admin.website;
const footer = (page: Page) => page.getByRole("contentinfo");

/**
 * Opens a public page after a save. Not `visit`: right after the pages are refreshed, the browser's
 * background prefetches can take long to settle, so this waits for the page itself instead.
 */
async function openSaved(page: Page, path: string) {
  await page.goto(path);
  await expect(page.locator("[data-splash]")).toHaveCount(0, { timeout: 15_000 });
}

async function openEditor(page: Page, tab?: keyof typeof w.tabs, signIn = true) {
  if (signIn) await loginAs(page);
  await visit(page, "/admin/website");
  await expect(page.getByRole("heading", { level: 1, name: w.title })).toBeVisible();
  if (tab) await page.getByRole("tab", { name: w.tabs[tab] }).click();
  return page.getByRole("tabpanel", { name: tab ? w.tabs[tab] : w.tabs.general });
}

/** Replaces a formatted-text field's text by typing, as a person would. */
async function typeInto(page: Page, field: ReturnType<Page["getByRole"]>, text: string) {
  await field.click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.press("Delete");
  await page.keyboard.type(text);
}

async function save(panel: ReturnType<Page["getByRole"]>, page: Page) {
  await panel.getByRole("button", { name: w.save }).click();
  await expect(page.getByText(w.saved).first()).toBeVisible();
}

test("the phone number and the tagline change on every page, and the Contact page can have its own number", async ({ page }) => {
  const panel = await openEditor(page);
  await expect(panel.getByRole("button", { name: w.save })).toBeDisabled();

  await panel.getByLabel(w.general.phoneLabel).fill("0917 555 0101");
  const tagline = panel.getByRole("textbox", { name: w.general.taglineLabel });
  await typeInto(page, tagline, "Cars, vans and motorcycles in ");
  // Bold, from the toolbar.
  await panel.getByRole("button", { name: w.editor.bold }).first().click();
  await page.keyboard.type("Palawan");
  await expect(panel.getByText(w.unsaved)).toBeVisible();
  await save(panel, page);

  await openSaved(page, "/about");
  await expect(footer(page).getByRole("link", { name: "0917 555 0101" })).toHaveAttribute("href", "tel:09175550101");
  await expect(footer(page).locator("strong", { hasText: "Palawan" })).toBeVisible();
  await openSaved(page, "/contact");
  await expect(page.getByRole("main").getByRole("link", { name: "0917 555 0101" })).toBeVisible();

  // The Contact page's own number; the footer keeps the general one.
  const contact = await openEditor(page, "contact", false);
  await contact.getByLabel(w.contact.ownPhone).check();
  await contact.getByRole("button", { name: w.save }).click();
  await expect(contact.getByText(w.required)).toBeVisible();
  await contact.getByLabel(w.contact.phoneLabel).fill("033 320 1234");
  await save(contact, page);
  await openSaved(page, "/contact");
  await expect(page.getByRole("main").getByRole("link", { name: "033 320 1234" })).toBeVisible();
  await expect(footer(page).getByRole("link", { name: "0917 555 0101" })).toBeVisible();
});

test("the About page: the story, the team (with a photo) and the values", async ({ page }) => {
  const panel = await openEditor(page, "about");
  await panel.getByLabel(w.about.leadLabel).fill("Two people, one Car key, and a business.");
  await typeInto(page, panel.getByRole("textbox", { name: w.about.storyLabel }), "We started in Palawan in 2026.");

  await panel.getByRole("button", { name: w.about.addMember }).click();
  const member = panel.getByRole("listitem").filter({ has: page.getByRole("heading", { name: w.about.member(5) }) });
  await member.getByLabel(w.about.nameLabel).fill("Ana Reyes");
  await member.getByLabel(w.about.roleLabel).fill("Driver");
  await member.getByLabel(w.about.photoLabel).setInputFiles({ name: "ana.png", mimeType: "image/png", buffer: SAMPLE_PHOTO_BUFFER });
  await expect(member.getByRole("img", { name: "Ana Reyes" })).toBeVisible();
  // Up to third place.
  await member.getByRole("button", { name: w.about.moveUp("Ana Reyes") }).click();

  const firstValue = panel.getByRole("listitem").filter({ has: page.getByRole("heading", { name: w.about.value(1) }) });
  await firstValue.getByLabel(w.about.valueTitleLabel).fill("Always on time");
  await save(panel, page);

  await openSaved(page, "/about");
  await expect(page.getByRole("heading", { level: 2, name: /Two people, one Car key/ })).toBeVisible();
  await expect(page.getByText("We started in Palawan in 2026.")).toBeVisible();
  const team = page.getByRole("region", { name: content.about.team.title });
  await expect(team.getByRole("listitem")).toHaveCount(4);
  await expect(team.getByRole("listitem").nth(2)).toContainText("Ana Reyes");
  await expect(team.getByRole("img", { name: "Ana Reyes, Driver" })).toBeVisible();
  await expect(page.getByRole("heading", { level: 3, name: "Always on time" })).toBeVisible();

  const [row] = await runSql<{ path: string }>(`select value -> 'team' -> 3 -> 'photo' ->> 'path' as path from public.site_content where key = 'about'`);
  expect(row.path).toMatch(/^team\/.+\.jpg$/);
});

test("the Contact page: hours, address, and a photo or a map beside them", async ({ page }) => {
  await fakeMaps(page);
  const panel = await openEditor(page, "contact");
  await typeInto(page, panel.getByRole("textbox", { name: w.contact.hoursLabel }), "Monday to Sunday, 6 AM to 10 PM");
  await typeInto(page, panel.getByRole("textbox", { name: w.contact.addressLabel }), "12 Fake Street, Jaro, Puerto Princesa City");

  await panel.getByLabel(w.contact.media.photo).check();
  await panel.getByLabel(w.contact.photoLabel, { exact: true }).setInputFiles({ name: "office.png", mimeType: "image/png", buffer: SAMPLE_PHOTO_BUFFER });
  await panel.getByLabel(w.contact.photoAltLabel).fill("Our office in Jaro, with two Cars in front");
  await save(panel, page);

  await openSaved(page, "/contact");
  await expect(page.getByText("Monday to Sunday, 6 AM to 10 PM")).toBeVisible();
  await expect(page.getByText("12 Fake Street, Jaro, Puerto Princesa City")).toBeVisible();
  await expect(page.getByRole("img", { name: "Our office in Jaro, with two Cars in front" })).toBeVisible();

  // A map instead: search for the place, or tap the map.
  const again = await openEditor(page, "contact", false);
  await again.getByLabel(w.contact.media.map).check();
  const place = again.getByRole("combobox", { name: w.contact.mapLabel });
  test.skip((await place.count()) === 0, "Built without NEXT_PUBLIC_GEOAPIFY_API_KEY");
  await again.getByRole("button", { name: w.save }).click();
  await expect(again.getByText(w.contact.mapPinMissing)).toBeVisible();
  await place.fill("Our office");
  await tap(page, w.contact.mapPicker, { lat: 10.72, lng: 122.56 });
  await expect(place).not.toHaveValue("Our office");
  await save(again, page);

  await openSaved(page, "/contact");
  const link = page.getByRole("link", { name: new RegExp(`^Open .* in Google Maps$`) });
  await expect(link).toHaveAttribute("href", "https://www.google.com/maps/search/?api=1&query=10.72,122.56");
  await expectNoA11yViolations(page);
});

test("the legal pages: the company's own text replaces the placeholder", async ({ page }) => {
  await visit(page, "/privacy");
  await expect(page.getByText(content.legal.notice)).toBeVisible();

  const panel = await openEditor(page, "privacy");
  await expect(panel.getByText(w.legal.placeholderNote)).toBeVisible();
  const body = panel.getByRole("textbox", { name: w.legal.bodyLabel });
  await typeInto(page, body, "");
  await panel.getByRole("button", { name: w.editor.heading, exact: true }).click();
  await page.keyboard.type("Who we are");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Ela's Car Rental, Puerto Princesa City.");
  await save(panel, page);

  await openSaved(page, "/privacy");
  await expect(page.getByText(content.legal.notice)).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 2, name: "Who we are" })).toBeVisible();
  await expect(page.getByText("Ela's Car Rental, Puerto Princesa City.")).toBeVisible();
  await expectNoA11yViolations(page);
});

test("only simple formatting reaches the website, even written straight into the database", async ({ page }) => {
  await runSql(`insert into public.site_content (key, value) values ('general', ${"$$"}{"phone": "0917 000 0000",
    "tagline": "<p onclick=\\"alert(1)\\">Hello <script>window.__hacked = true</script><a href=\\"javascript:alert(1)\\">there</a> <img src=x onerror=alert(1)></p>"}${"$$"})`);
  // Like the editor does after saving.
  await fetch("http://localhost:3100/api/site-content/revalidate", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.EMAIL_SEND_SECRET ?? "e2e-email-send-secret"}` },
  });
  await openSaved(page, "/");
  const tagline = footer(page).locator("p", { hasText: "Hello" });
  await expect(tagline).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { __hacked?: boolean }).__hacked)).toBeUndefined();
  expect(await tagline.getAttribute("onclick")).toBeNull();
  await expect(tagline.locator("[onclick], img, script")).toHaveCount(0);
  await expect(tagline.locator("a")).not.toHaveAttribute("href", /javascript/);
});

test("renter photos: staff change what a photo is described as", async ({ page }) => {
  const r = w.rentals;
  await runSql(`insert into public.rental_photos (photo_path, caption) values ('rentals/sample.jpg', 'A renter with a sedan')`);
  await loginAs(page);
  await visit(page, "/admin/website");
  await page.getByRole("tab", { name: w.rentalsTab }).click();
  const panel = page.getByRole("tabpanel", { name: w.rentalsTab });

  await panel.getByRole("button", { name: r.editDescriptionLabel("A renter with a sedan") }).click();
  const dialog = page.getByRole("dialog", { name: r.edit.title });
  const field = dialog.getByLabel(r.add.caption);
  await expect(field).toHaveValue("A renter with a sedan");
  await field.fill("x".repeat(201));
  await dialog.getByRole("button", { name: r.edit.submit }).click();
  await expect(dialog.getByText(r.add.captionTooLong)).toBeVisible();

  await field.fill("  Sir Mark with the Mitsubishi Xpander he rented  ");
  await dialog.getByRole("button", { name: r.edit.submit }).click();
  await expect(page.getByText(r.edit.saved).first()).toBeVisible();
  await expect(dialog).toBeHidden();
  await expect(panel.getByText("Sir Mark with the Mitsubishi Xpander he rented")).toBeVisible();

  const [row] = await runSql<{ caption: string }>(`select caption from public.rental_photos`);
  expect(row.caption).toBe("Sir Mark with the Mitsubishi Xpander he rented");

  // Emptied, the photo falls back to the built-in description.
  await panel.getByRole("button", { name: r.editDescriptionLabel("Sir Mark with the Mitsubishi Xpander he rented") }).click();
  await dialog.getByLabel(r.add.caption).fill("");
  await dialog.getByRole("button", { name: r.edit.submit }).click();
  await expect(panel.getByText(r.noCaption)).toBeVisible();
  const [emptied] = await runSql<{ caption: string }>(`select caption from public.rental_photos`);
  expect(emptied.caption).toBe("");
});

test("refreshing the pages needs the Website editor page", async ({ page }) => {
  expect((await page.request.post("/api/site-content/revalidate")).status()).toBe(401);
  await loginAs(page, "/admin/login", "operations@carrental.example");
  await visit(page, "/admin/website");
  await expect(page.getByRole("heading", { level: 1, name: content.admin.forbidden.title })).toBeVisible();
  expect((await page.request.post("/api/site-content/revalidate")).status()).toBe(401);
});
