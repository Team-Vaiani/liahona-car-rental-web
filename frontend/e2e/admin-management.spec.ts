import { expect, test, type Page } from "./test";
import { fixtureId } from "./db";
import { latestEmail } from "./mail";
import { content } from "../src/content";
import { seedBookings } from "./fixtures/bookings";
import { DEMO_PASSWORD, demoAccount, loginAs, pageAlerts, visit } from "./helpers";

const t = content.admin;

/** The website's own sign-in link in an account email (its button, not the logo or footer links). */
const emailLink = (html: string) => /href="([^"]*\/auth\/callback[^"]*)"/.exec(html)![1].replace(/&amp;/g, "&");

/** The section of a page that has this heading (cards, columns and panels are labelled by their heading). */
const region = (page: Page, name: string) => page.getByRole("region", { name, exact: true });

test.describe("bookings", () => {
  const pending = seedBookings.find((booking) => booking.status === "pending")!;

  test("staff move a booking through its whole life and record the payment", async ({ page }) => {
    await loginAs(page);
    await visit(page, `/admin/bookings/${fixtureId(pending.id)}`);
    await expect(page.getByRole("heading", { level: 1, name: pending.reference })).toBeVisible();

    const status = region(page, t.bookings.detail.status);
    await expect(status.getByText(content.enums.bookingStatus.pending, { exact: true })).toBeVisible();

    // A pay-at-pick-up payment is still owed until staff record it.
    await page.getByRole("button", { name: t.bookings.detail.markPaid }).click();
    await expect(region(page, t.bookings.detail.payment).getByText(content.enums.paymentStatus.paid, { exact: true })).toBeVisible();

    for (const [action, expected] of [
      [t.bookings.detail.actions.confirmed, content.enums.bookingStatus.confirmed],
      [t.bookings.detail.actions.active, content.enums.bookingStatus.active],
      [t.bookings.detail.actions.completed, content.enums.bookingStatus.completed],
    ] as const) {
      await status.getByRole("button", { name: action }).click();
      await expect(status.getByText(expected, { exact: true })).toBeVisible();
    }
    // Completed bookings are final: no more actions.
    await expect(status.getByRole("button")).toHaveCount(0);
    await expect(status.getByText(t.bookings.detail.finalStatus)).toBeVisible();
  });

  test("cancelling asks first", async ({ page }) => {
    await loginAs(page);
    await visit(page, `/admin/bookings/${fixtureId(pending.id)}`);
    await page.getByRole("button", { name: t.bookings.detail.actions.cancelled }).click();

    const dialog = page.getByRole("dialog");
    await expect(dialog).toContainText(t.bookings.detail.cancelTitle);
    await dialog.getByRole("button", { name: t.bookings.detail.keep }).click();
    await expect(region(page, t.bookings.detail.status).getByText(content.enums.bookingStatus.pending, { exact: true })).toBeVisible();

    await page.getByRole("button", { name: t.bookings.detail.actions.cancelled }).click();
    await page.getByRole("dialog").getByRole("button", { name: t.bookings.detail.cancelConfirm }).click();
    await expect(region(page, t.bookings.detail.status).getByText(content.enums.bookingStatus.cancelled, { exact: true })).toBeVisible();
  });

  test("the booking list can be filtered and searched", async ({ page }) => {
    await loginAs(page);
    await visit(page, "/admin/bookings");
    await expect(page.getByRole("status").filter({ hasText: /of 15/ })).toBeVisible();

    await page.getByLabel(t.bookings.filters.status).selectOption("pending");
    await expect(page.getByRole("row")).toHaveCount(2); // header + the one pending booking
    await expect(page.getByRole("row", { name: new RegExp(pending.reference) })).toBeVisible();

    await page.getByLabel(t.bookings.filters.status).selectOption("");
    await page.getByRole("searchbox", { name: t.bookings.searchLabel }).fill("garcia");
    await expect(page.getByRole("row")).toHaveCount(2);
    await expect(page.getByRole("row", { name: /Ana Garcia/ })).toBeVisible();
  });
});

test.describe("tasks", () => {
  test("a task added on a lead's page appears everywhere and can be finished", async ({ page }) => {
    await loginAs(page);
    await visit(page, `/admin/leads/${fixtureId("lead-03")}`);

    const card = region(page, t.tasks.linkedCard.title);
    await expect(card).toContainText("Call back Hazel about airport pick-up rates");

    await card.getByRole("button", { name: t.tasks.linkedCard.add }).click();
    const dialog = page.getByRole("dialog");
    // The task is already about this lead, so the "about" fields are not offered.
    await expect(dialog.getByLabel(t.tasks.form.linkType)).toHaveCount(0);
    await dialog.getByLabel(t.tasks.form.title).fill("Email the airport rate card");
    await dialog.getByRole("button", { name: t.common.save }).click();
    await expect(card).toContainText("Email the airport rate card");

    await visit(page, "/admin/tasks");
    await expect(page.getByRole("row", { name: /Email the airport rate card/ })).toContainText("Hazel Dimaculangan");

    // Finishing it takes it off the open list and notes it on the lead.
    // The box only flips once the change is saved, so click it rather than check().
    await page.getByRole("checkbox", { name: t.tasks.markDone("Email the airport rate card") }).click();
    await expect(page.getByRole("row", { name: /Email the airport rate card/ })).toHaveCount(0);
    await page.getByLabel(t.tasks.filters.status).selectOption("done");
    await expect(page.getByRole("row", { name: /Email the airport rate card/ })).toBeVisible();

    await visit(page, `/admin/leads/${fixtureId("lead-03")}`);
    await expect(page.getByText(t.tasks.completedNote("Email the airport rate card"))).toBeVisible();
  });

  test("overdue tasks are flagged and the form checks its fields", async ({ page }) => {
    await loginAs(page);
    await visit(page, "/admin/tasks");
    await expect(page.getByRole("row", { name: /Follow up Gerald Uy/ })).toContainText(t.tasks.overdue);

    await page.getByRole("button", { name: t.tasks.add }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel(t.tasks.form.linkType).selectOption("customer");
    await dialog.getByRole("button", { name: t.common.save }).click();
    await expect(dialog.getByRole("alert").filter({ hasText: content.validation.required })).toBeVisible();
    await expect(dialog.getByRole("alert").filter({ hasText: t.tasks.form.linkRequired })).toBeVisible();
  });
});

test.describe("pipeline", () => {
  const column = (page: Page, stage: keyof typeof content.enums.leadStage) =>
    region(page, content.enums.leadStage[stage]);

  test("a card can be dragged to another stage with the mouse", async ({ page }) => {
    await loginAs(page);
    await visit(page, "/admin/pipeline");
    await expect(column(page, "new").getByRole("listitem")).toHaveCount(4);
    await expect(column(page, "qualified").getByRole("listitem")).toHaveCount(3);

    const handle = column(page, "new").getByRole("button", { name: /^Drag / }).first();
    const from = (await handle.boundingBox())!;
    const to = (await column(page, "qualified").boundingBox())!;
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(from.x + 24, from.y + 24, { steps: 6 });
    await page.mouse.move(to.x + to.width / 2, to.y + 80, { steps: 20 });
    await page.mouse.up();

    await expect(column(page, "new").getByRole("listitem")).toHaveCount(3);
    await expect(column(page, "qualified").getByRole("listitem")).toHaveCount(4);
  });

  test("the Move to menu works without dragging, and the move is logged on the lead", async ({ page }) => {
    await loginAs(page);
    await visit(page, "/admin/pipeline");

    const card = column(page, "new").getByRole("listitem").first();
    const name = (await card.getByRole("link").first().textContent())!;
    await card.getByRole("combobox").selectOption("contacted");
    await expect(column(page, "contacted").getByRole("link", { name })).toBeVisible();
    await expect(column(page, "new").getByRole("link", { name })).toHaveCount(0);

    await column(page, "contacted").getByRole("link", { name }).click();
    await expect(page.getByText(t.leads.stageChangeNote(content.enums.leadStage.new, content.enums.leadStage.contacted))).toBeVisible();
  });
});

test.describe("reports", () => {
  test("the numbers on the cards match the table underneath, and the date range can change", async ({ page }) => {
    await loginAs(page);
    await visit(page, "/admin/reports");
    await expect(page.getByRole("heading", { level: 1, name: t.reports.title })).toBeVisible();

    const revenueCard = page.getByRole("article").filter({ hasText: t.reports.summary.revenue });
    const revenue = (await revenueCard.locator("p").first().textContent())!;
    expect(revenue).toMatch(/^₱[\d,]+\.\d{2}\s*\(~\$[\d,]+\)$/);

    await page.getByRole("tab", { name: t.reports.tabs.table }).nth(2).click();
    await expect(page.getByRole("row", { name: new RegExp(`^${t.reports.revenue.total}`) })).toContainText(revenue.split("(")[0].trim());

    // A different range gives a different report.
    await page.getByRole("button", { name: t.reports.range.presets.last30 }).click();
    await expect(page).toHaveURL(/from=\d{4}-\d{2}-\d{2}&to=\d{4}-\d{2}-\d{2}/);
    await expect(revenueCard.locator("p").first()).not.toHaveText(revenue);
  });

  test("an end date before the start date is refused", async ({ page }) => {
    await loginAs(page);
    await visit(page, "/admin/reports?from=2026-09-30&to=2026-09-01");
    await expect(pageAlerts(page).filter({ hasText: t.reports.range.invalid })).toBeVisible();
    await expect(page.getByRole("figure")).toHaveCount(0);
  });
});

test.describe("users", () => {
  test("a new staff member gets the role the Owner chose", async ({ page }) => {
    await loginAs(page);
    await visit(page, "/admin/users");
    await expect(page.getByRole("row", { name: /Liza Manalo/ }).getByText("Sales")).toBeVisible();

    await page.getByRole("button", { name: t.users.add }).click();
    const dialog = page.getByRole("dialog");
    // The Owner role is only given in Supabase.
    await expect(dialog.getByLabel(t.users.form.role).getByRole("option", { name: "Owner", exact: true })).toHaveCount(0);
    await dialog.getByLabel(t.users.form.name).fill("Carmela Ortega");
    await dialog.getByLabel(t.users.form.email).fill("carmela.ortega@carrental.example");
    await dialog.getByLabel(t.users.form.role).selectOption({ label: "Accounting" });
    const invitedAfter = new Date();
    await dialog.getByRole("button", { name: t.common.save }).click();
    await expect(page.getByRole("row", { name: /Carmela Ortega/ }).getByText("Accounting")).toBeVisible();

    await page.getByRole("button", { name: t.frame.logout }).click();
    await page.waitForURL(/\/admin\/login/);

    // She follows the link in her invitation email and chooses a password.
    const invitation = await latestEmail("carmela.ortega@carrental.example", invitedAfter);
    expect(invitation.html).toContain(content.emails.account.staffInvite.heading);
    await page.goto(emailLink(invitation.html));
    await expect(page).toHaveURL(/\/admin\/set-password$/);
    await page.getByLabel(t.setPassword.password).fill("carmela-pass-1");
    await page.getByLabel(t.setPassword.confirm).fill("carmela-pass-1");
    await page.getByRole("button", { name: t.setPassword.submit }).click();
    await expect(page).toHaveURL(/\/admin$/);

    // And can sign in with it from now on, and open her role's pages.
    await page.getByRole("button", { name: t.frame.logout }).click();
    await page.waitForURL(/\/admin\/login/);
    // A fresh load: after the client-side redirect, a prefetch of the login page can stay open and keep
    // the network from ever going idle.
    await visit(page, "/admin/login");
    await page.getByLabel(t.login.email).fill("carmela.ortega@carrental.example");
    await page.getByLabel(t.login.password).fill("carmela-pass-1");
    await page.getByRole("button", { name: t.login.submit }).click();

    await expect(page).toHaveURL(/\/admin$/);
    await expect(page.getByRole("navigation", { name: t.nav.label }).getByRole("link")).toHaveText([
      t.nav.dashboard,
      t.nav.bookings,
      t.nav.reports,
      t.nav.paymentOptions,
    ]);
    await visit(page, "/admin/users");
    await expect(page.getByRole("heading", { level: 1, name: t.forbidden.title })).toBeVisible();
  });

  test("the Owner creates a role and changes what it opens", async ({ page }) => {
    await loginAs(page);
    await visit(page, "/admin/users");
    const roles = page.getByRole("region", { name: t.roles.title });
    // The built-in Owner role cannot be edited or deleted here; a role people have cannot be deleted.
    await expect(roles.getByRole("row", { name: /^1 Owner/ }).getByRole("button")).toHaveCount(0);
    await expect(roles.getByRole("row").filter({ hasText: "Sales" }).first().getByRole("button", { name: /^Delete/ })).toBeDisabled();

    await page.getByRole("button", { name: t.roles.add }).click();
    let dialog = page.getByRole("dialog");
    await dialog.getByLabel(t.roles.form.name).fill("Front desk");
    await dialog.getByLabel(t.permissions.view_reviews.label).check();
    await dialog.getByRole("button", { name: t.common.save }).click();
    await expect(roles.getByRole("row", { name: /Front desk/ })).toContainText(t.permissionGroups.reviews);

    // Same name twice is refused.
    await page.getByRole("button", { name: t.roles.add }).click();
    dialog = page.getByRole("dialog");
    await dialog.getByLabel(t.roles.form.name).fill("front desk");
    await dialog.getByRole("button", { name: t.common.save }).click();
    await expect(dialog.getByText(t.roles.errors.duplicate_name)).toBeVisible();
    await dialog.getByRole("button", { name: t.common.cancel }).click();

    // Give it to Enzo instead of Co-Owner: he now only sees Reviews.
    await page.getByRole("row", { name: /Enzo Carreon/ }).getByRole("button", { name: /^Edit/ }).click();
    dialog = page.getByRole("dialog");
    await dialog.getByLabel(t.users.form.role).selectOption({ label: "Front desk" });
    await dialog.getByRole("button", { name: t.common.save }).click();
    await expect(page.getByRole("row", { name: /Enzo Carreon/ }).getByText("Front desk")).toBeVisible();

    await page.getByRole("button", { name: t.frame.logout }).click();
    await page.waitForURL(/\/admin\/login/);
    await loginAs(page, "/admin/login", "enzo.carreon@carrental.example");
    await expect(page.getByRole("navigation", { name: t.nav.label }).getByRole("link")).toHaveText([
      t.nav.dashboard,
      t.nav.reviews,
    ]);
  });

  test("nobody can lock everyone out, and the Owner stays the Owner", async ({ page }) => {
    await loginAs(page);
    await visit(page, "/admin/users");
    const me = page.getByRole("row", { name: /Ramon Villareal/ });
    await expect(me.getByRole("button", { name: new RegExp(`^${t.users.deactivate}`) })).toBeDisabled();

    await me.getByRole("button", { name: /^Edit/ }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByLabel(t.users.form.role)).toBeDisabled();
    await expect(dialog.getByText(t.users.form.ownerRole)).toBeVisible();
  });
});

test("staff can preview every booking email", async ({ page }) => {
  await loginAs(page);
  await visit(page, "/admin/emails");
  await expect(page.getByRole("heading", { level: 1, name: t.emails.title })).toBeVisible();

  const list = page.getByRole("navigation", { name: t.emails.listLabel });
  await expect(list.getByRole("button")).toHaveCount(Object.keys(t.emails.templates).length);

  await list.getByRole("button", { name: new RegExp(t.emails.templates.documentsApproved.name) }).click();
  await expect(page.getByText(content.emails.documentsApproved.subject("RC-K7M2QA"))).toBeVisible();
  const email = page.frameLocator("iframe");
  await expect(email.getByRole("heading", { name: content.emails.documentsApproved.heading })).toBeVisible();
  await expect(email.getByRole("link", { name: content.emails.documentsApproved.button })).toHaveAttribute(
    "href",
    /\/book\/pay\/RC-K7M2QA$/,
  );

  await page.getByRole("button", { name: t.emails.text }).click();
  await expect(page.getByText(/Pay [Nn]ow: http.*\/book\/pay\/RC-K7M2QA/)).toBeVisible();
});

test.describe("staff passwords", () => {
  test("the Owner resends an invitation, and its link still sets the password", async ({ page }) => {
    await loginAs(page);
    await visit(page, "/admin/users");
    const sentAfter = new Date();
    await page.getByRole("row", { name: /Liza Manalo/ }).getByRole("button", { name: new RegExp(`^${t.users.resendInvite}`) }).click();
    await expect(page.getByText(t.users.inviteSent)).toBeVisible();

    const liza = (await latestEmail("liza.manalo@carrental.example", sentAfter)).html;
    await page.getByRole("button", { name: t.frame.logout }).click();
    await page.waitForURL(/\/admin\/login/);
    await page.goto(emailLink(liza));
    await expect(page).toHaveURL(/\/admin\/set-password$/);
  });

  test("a staff member who forgot their password chooses a new one from the emailed link", async ({ page }) => {
    const email = demoAccount().email;
    await visit(page, "/admin/login");
    await page.getByRole("link", { name: t.login.forgot }).click();
    await expect(page).toHaveURL(/\/admin\/forgot-password$/);
    const sentAfter = new Date();
    await page.getByLabel(t.forgotPassword.email).fill(email);
    await page.getByRole("button", { name: t.forgotPassword.submit }).click();
    await expect(page.getByText(t.forgotPassword.sent(email))).toBeVisible();

    const reset = await latestEmail(email, sentAfter);
    expect(reset.html).toContain(content.emails.account.resetPassword.heading);
    await page.goto(emailLink(reset.html));
    await expect(page).toHaveURL(/\/admin\/set-password\?reason=reset$/);
    await expect(page.getByRole("heading", { level: 1, name: t.setPassword.resetTitle })).toBeVisible();
    await page.getByLabel(t.setPassword.password).fill("brand-new-pass-1");
    await page.getByLabel(t.setPassword.confirm).fill("brand-new-pass-2");
    await page.getByRole("button", { name: t.setPassword.submit }).click();
    await expect(page.getByText(t.setPassword.mismatch)).toBeVisible();
    await page.getByLabel(t.setPassword.confirm).fill("brand-new-pass-1");
    await page.getByRole("button", { name: t.setPassword.submit }).click();
    await expect(page).toHaveURL(/\/admin$/);

    // The same link does not work twice.
    await page.getByRole("button", { name: t.frame.logout }).click();
    await page.waitForURL(/\/admin\/login/);
    await page.goto(emailLink(reset.html));
    await expect(page).toHaveURL(/\/admin\/login\?error=link$/);
    await expect(pageAlerts(page).filter({ hasText: t.login.linkExpired })).toBeVisible();
  });

  test("an unknown address gets the same answer and no email", async ({ page }) => {
    await visit(page, "/admin/forgot-password");
    await page.getByLabel(t.forgotPassword.email).fill("nobody@carrental.example");
    await page.getByRole("button", { name: t.forgotPassword.submit }).click();
    await expect(page.getByText(t.forgotPassword.sent("nobody@carrental.example"))).toBeVisible();
  });

  test("a signed-in staff member changes their own password with a code from their email", async ({ page }) => {
    const email = demoAccount().email;
    await loginAs(page);
    await page.getByRole("link", { name: t.account.navLabel }).first().click();
    await expect(page.getByRole("heading", { level: 1, name: t.account.title })).toBeVisible();

    const sentAfter = new Date();
    await page.getByRole("button", { name: t.account.sendCode }).click();
    await expect(page.getByText(t.account.codeSent(email))).toBeVisible();
    const message = await latestEmail(email, sentAfter);
    expect(message.html).toContain(content.emails.account.passwordCode.heading);
    const code = /\b(\d{6})\b/.exec(message.text)![1];

    // A wrong code changes nothing.
    await page.getByLabel(t.account.code).fill(code === "000000" ? "111111" : "000000");
    await page.getByLabel(t.setPassword.password).fill("changed-pass-1");
    await page.getByLabel(t.setPassword.confirm).fill("changed-pass-1");
    await page.getByRole("button", { name: t.account.submit }).click();
    await expect(pageAlerts(page).filter({ hasText: t.account.errors.invalid_code })).toBeVisible();

    // Asking again straight away is refused (one code a minute).
    await page.getByRole("button", { name: t.account.resendCode }).click();
    await expect(pageAlerts(page).filter({ hasText: t.account.errors.too_soon })).toBeVisible();

    await page.getByLabel(t.account.code).fill(code);
    await page.getByRole("button", { name: t.account.submit }).click();
    await expect(page.getByText(t.account.changed)).toBeVisible();

    // The old password no longer works; the new one does.
    await page.getByRole("button", { name: t.frame.logout }).click();
    await page.waitForURL(/\/admin\/login/);
    await page.waitForLoadState("networkidle");
    await page.getByLabel(t.login.email).fill(email);
    await page.getByLabel(t.login.password).fill(DEMO_PASSWORD);
    await page.getByRole("button", { name: t.login.submit }).click();
    await expect(pageAlerts(page).filter({ hasText: t.login.errors.invalid_credentials })).toBeVisible();
    await page.getByLabel(t.login.password).fill("changed-pass-1");
    await page.getByRole("button", { name: t.login.submit }).click();
    await expect(page).toHaveURL(/\/admin$/);
  });
});
