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
  await expect(rows).toHaveText(["Note", "Prayer", "Reminder"]);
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
  await openCreate(page);
  await expect(rows.first()).toHaveAttribute("data-create-kind", "prayer");
  await rows.first().click();
  await sheet(page).getByLabel("Prayer for").fill("Synthetic outreach");
  await audit(page, "personal-create-prayer");
  await sheet(page).getByRole("button", { name: "Save prayer" }).click();
  await expect(page.getByTestId("prayer-row").filter({ hasText: "Synthetic outreach" })).toBeVisible();

  // Reminder from the + on Calendar: today's list shows it without a reload.
  await page.goto("/account/calendar");
  await openCreate(page);
  await expect(rows.first()).toHaveAttribute("data-create-kind", "personalReminder");
  await page.keyboard.press("Escape");
  // The form starts on the day that is open in Calendar.
  await page.locator("[data-calendar-week] [data-day]").last().click();
  const openDay = await page.locator('[data-calendar-week] [aria-pressed="true"]').getAttribute("data-day");
  await openCreate(page);
  await rows.first().click();
  await expect(sheet(page).getByLabel("Date")).toHaveValue(openDay!);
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

  // Activity rows open the prayer or the reminder itself.
  await page.goto("/account/activity");
  await page.locator('[data-activity-row="prayer"] a').click();
  await expect(page.locator("[data-prayer-detail]")).toContainText("Synthetic outreach");
  await page.goto("/account/activity");
  await page.locator('[data-activity-row="reminder"] a').click();
  await expect(page.locator("[data-calendar-detail]")).toContainText("Call the prayer team");
});
