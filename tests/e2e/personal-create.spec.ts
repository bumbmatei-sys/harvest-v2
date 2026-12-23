import { mkdir } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect as base, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { smallTouchTargets } from "./helpers/touch-targets";

// The personal + sheet (navigation reference, Personal → Create): Reminder and Prayer open real forms and save the person's own records; Message is offered only with a
// community to message in (unit-tested). Synthetic data only. Screenshots go to R5_SHOTS (default audit-shots/), never committed.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce" });
const dir = process.env.R5_SHOTS ?? "audit-shots", headers = { origin };
const sheet = (page: Page) => page.locator("[data-slot='phone-sheet']");

async function audit(page: Page, name: string) {
  for (const mode of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
    await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, mode);
    await settleForAxe(page);
    expect.soft(await smallTouchTargets(page, { scope: "[data-slot='phone-sheet']", heightOnly: true }), `${name} ${mode} targets under 44px`).toEqual([]);
    const result = await new AxeBuilder({ page }).include("[data-slot='phone-sheet']").withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    expect.soft(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), `${name} ${mode} axe`).toEqual([]);
    await page.screenshot({ path: `${dir}/${name}-390-${mode}.png` });
  }
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
}
// A click before the page has hydrated does nothing on a slow (dev) server, so the open is retried.
async function openCreate(page: Page) {
  await expect(async () => {
    if (!(await sheet(page).isVisible())) await page.locator("[data-phone-create]").click();
    await expect(sheet(page)).toBeVisible({ timeout: 3_000 });
  }).toPass();
}

test("personal Create: the + lists real actions, and Prayer and Reminder save", async ({ page }) => {
  test.setTimeout(300_000);
  await mkdir(dir, { recursive: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, `create-${randomUUID()}@example.invalid`);
  expect((await page.request.post("/api/account/onboarding", { headers, data: { action: "save", name: "Paul Grant", locale: null, cityRegion: null } })).ok()).toBe(true);

  await page.goto("/account/welcome");
  await openCreate(page);
  const rows = sheet(page).locator("[data-create-kind]");
  // Note, Prayer, Reminder; no community to message in yet. No search or descriptions (missing-screens reference).
  await expect(rows).toHaveText(["Note", "Prayer", "Reminder", "Personal event"]);
  await expect(sheet(page).getByRole("combobox")).toHaveCount(0);
  await audit(page, "personal-create");
  await page.keyboard.press("Escape");

  // A private note saves through the person's notes.
  await openCreate(page);
  await rows.filter({ hasText: "Note" }).click();
  await sheet(page).getByLabel("Title").fill("Synthetic sermon notes");
  await sheet(page).getByLabel("Note", { exact: true }).fill("Be still.");
  await audit(page, "personal-create-note");
  await sheet(page).getByRole("button", { name: "Save note" }).click();
  await expect(sheet(page)).toHaveCount(0);
  const saved = await (await page.request.get("/api/account/notes")).json();
  expect(saved.notes.map((note: { title: string; body: string }) => [note.title, note.body])).toEqual([["Synthetic sermon notes", "Be still."]]);

  // Prayer, added from the + on the Prayer screen: listed first, saved, and listed without a reload.
  await page.goto("/account/prayer");
  await expect(page.locator("[data-phone-header-row] [data-phone-destination]")).toHaveText("Prayer");
  await openCreate(page);
  await expect(rows.first()).toHaveAttribute("data-create-kind", "prayer");
  await rows.first().click();
  await sheet(page).getByLabel("Prayer for").fill("Synthetic outreach");
  await audit(page, "personal-create-prayer");
  await sheet(page).getByRole("button", { name: "Save prayer" }).click();
  await expect(page.getByTestId("prayer-row").filter({ hasText: "Synthetic outreach" })).toBeVisible();

  // Reminder from the + on Calendar: today's list shows it without a reload.
  await page.goto("/account/calendar");
  await expect(page.locator("[data-phone-header-row] [data-phone-destination]")).toHaveText("Calendar");
  await openCreate(page);
  await expect(rows.first()).toHaveAttribute("data-create-kind", "personalReminder");
  await page.keyboard.press("Escape");
  // The form starts on the day that is open in Calendar.
  await page.locator("[data-calendar-week] [data-day]").last().click();
  const openDay = await page.locator('[data-calendar-week] [aria-pressed="true"]').getAttribute("data-day");
  await openCreate(page);
  await rows.first().click();
  await expect(sheet(page).getByLabel("Date")).toHaveAttribute("data-date-field", openDay!);
  await sheet(page).getByLabel("Remind me to").fill("Call the welcome team");
  await audit(page, "personal-create-reminder");
  await sheet(page).getByRole("button", { name: "Save reminder" }).click();
  await expect(page.getByTestId("calendar-row").filter({ hasText: "Call the welcome team" })).toBeVisible();

  // Edit the reminder from its sheet.
  await page.getByTestId("calendar-row").filter({ hasText: "Call the welcome team" }).click();
  await sheet(page).getByRole("button", { name: "Edit reminder" }).click();
  await expect(sheet(page).getByLabel("Reminder", { exact: true })).toHaveValue("Call the welcome team");
  await sheet(page).getByLabel("Reminder", { exact: true }).fill("Call the prayer team");
  await audit(page, "personal-reminder-edit");
  await sheet(page).getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByTestId("calendar-row").filter({ hasText: "Call the prayer team" })).toBeVisible();

  // "Personal event" opens the calendar's own new-event form, and the address forgets the request.
  await page.goto("/account/calendar");
  await openCreate(page);
  await sheet(page).getByRole("option", { name: "Personal event" }).click();
  await expect(page.locator("[data-calendar-form]")).toBeVisible();
  await expect(page).toHaveURL(/\/account\/calendar$/);
  await page.keyboard.press("Escape");
  await expect(page.locator("[data-calendar-form]")).toHaveCount(0);
  // Asking again on the same screen opens it again, every time.
  for (let again = 0; again < 2; again++) {
    await openCreate(page);
    await sheet(page).getByRole("option", { name: "Personal event" }).click();
    await expect(page.locator("[data-calendar-form]")).toBeVisible();
    await expect(page).toHaveURL(/\/account\/calendar$/);
    await page.keyboard.press("Escape");
    await expect(page.locator("[data-calendar-form]")).toHaveCount(0);
  }

  // Activity rows open the prayer or the reminder itself.
  await page.goto("/account/activity");
  // Activity is a screen of its own on a phone: its name and Back.
  await expect(page.getByTestId("account-phone-header")).toContainText("Activity");
  await page.locator('[data-activity-row="prayer"] a').click();
  await expect(page.locator("[data-prayer-detail]")).toContainText("Synthetic outreach");
  // Closing it drops it from the address: adding another prayer (which remounts the list) does not reopen it.
  await page.keyboard.press("Escape");
  await expect(page).toHaveURL(/\/account\/prayer$/);
  await openCreate(page);
  await rows.first().click();
  await sheet(page).getByLabel("Prayer for").fill("Second synthetic prayer");
  await sheet(page).getByRole("button", { name: "Save prayer" }).click();
  await expect(page.getByTestId("prayer-row").filter({ hasText: "Second synthetic prayer" })).toBeVisible();
  await expect(page.locator("[data-prayer-detail]")).toHaveCount(0);
  // Nor does Back after leaving the screen.
  await page.locator("[data-app-dock]").getByRole("link", { name: "Home" }).click();
  await expect(page).toHaveURL(/\/account\/welcome$/);
  await page.goBack();
  await expect(page.getByTestId("prayer-row").first()).toBeVisible();
  await expect(page.locator("[data-prayer-detail]")).toHaveCount(0);
  await page.goto("/account/activity");
  await page.locator('[data-activity-row="reminder"] a').click();
  await expect(page.locator("[data-calendar-detail]")).toContainText("Call the prayer team");
  await page.keyboard.press("Escape");
  await expect(page).toHaveURL(/\/account\/calendar$/);
  // A day that does not exist in the address is ignored.
  await page.goto("/account/calendar?day=2026-99-99");
  await expect(page.locator("[data-calendar-week]")).toBeVisible();
});

test("personal Create with a community: New message (people load) and Post in the community", async ({ page, browser }) => {
  test.setTimeout(300_000);
  await mkdir(dir, { recursive: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, `create-host-${randomUUID()}@example.invalid`);
  expect((await page.request.post("/api/account/onboarding", { headers, data: { action: "save", name: "Ruth Lane", locale: null, cityRegion: null } })).ok()).toBe(true);
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const slug = `pc-${randomUUID().slice(0, 8)}`, api = `/api/workspaces/${tenant}`;
  const community = await (await page.request.post(`${api}/communities`, { headers, data: { name: "Discipleship", slug } })).json();
  const settings = await (await page.request.patch(`${api}/communities/${community.id}`, { headers, data: { version: community.version, visibility: "listed", allowOpen: true } })).json();
  expect((await page.request.post(`${api}/communities/${community.id}/publish`, { headers, data: { version: settings.version, published: true } })).ok()).toBe(true);
  expect((await page.request.put(`/api/communities/${slug}/chat/settings`, { headers, data: { chatEnabled: true, dmPolicy: "members" } })).ok()).toBe(true);
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
  try {
    const member = await context.newPage();
    await signIn(member, `create-member-${randomUUID()}@example.invalid`);
    expect((await member.request.post("/api/account/onboarding", { headers, data: { action: "save", name: "Paul Grant", locale: null, cityRegion: null } })).ok()).toBe(true);
    expect((await member.request.post(`/api/communities/${slug}/join`, { headers, data: { rulesVersion: 0, adult: true } })).ok()).toBe(true);
    await member.goto("/account/welcome");
    await openCreate(member);
    const rows = sheet(member).locator("[data-create-kind]");
    await expect(rows).toHaveText(["Note", "New message", "Prayer", "Reminder", "Personal event", "Post in Discipleship"]);
    await audit(member, "personal-create-community");
    await rows.filter({ hasText: "New message" }).click();
    await expect(sheet(member)).toContainText("Personal · Direct message");
    await expect(sheet(member).getByRole("button", { name: "Ruth Lane" })).toBeVisible();
    await audit(member, "personal-create-message");
    // A host may post: the community row says what it does.
    await page.goto("/account/welcome");
    await openCreate(page);
    await expect(sheet(page).locator("[data-create-group='communityPost']")).toContainText("Post in Discipleship");
    await audit(page, "personal-create-post-row");
  } finally { await context.close(); }
});
