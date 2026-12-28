import { mkdir } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect as base, test, type Page, type Locator } from "./helpers/test";
import { signIn } from "./helpers/session";
import { pickDay } from "./helpers/date-field";
import { settleForAxe } from "./helpers/settle";
import { smallTouchTargets } from "./helpers/touch-targets";

// R5-8 Calendar (navigation reference, Personal → Calendar): the month, a week strip, Day and Week, and the day's items; a private reminder is added, marked done and deleted. Synthetic data only.
// Screenshots go to R5_SHOTS (default audit-shots/), never committed.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce" });
const dir = process.env.R5_SHOTS ?? "audit-shots";

async function audit(page: Page, name: string, scope = "main") {
  for (const mode of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
    await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, mode);
    await settleForAxe(page);
    expect.soft(await smallTouchTargets(page, { scope, heightOnly: true }), `${name} ${mode} targets under 44px`).toEqual([]);
    const result = await new AxeBuilder({ page }).include(scope).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    expect.soft(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), `${name} ${mode} axe`).toEqual([]);
    await page.screenshot({ path: `${dir}/personal-${name}-390-${mode}.png` });
  }
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.evaluate(() => { const root = document.documentElement; root.dataset.theme = "light"; root.classList.remove("dark"); });
}

test("Calendar: a free day, then add, finish and delete private reminders; Day and Week", async ({ page }) => {
  test.setTimeout(300_000);
  await mkdir(dir, { recursive: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  await page.goto("/account/calendar");
  const month = page.locator("[data-calendar-month]");
  await expect(month).toBeVisible();
  await expect(page.getByText("A free day")).toBeVisible();
  const today = await page.evaluate(() => { const d = new Date(), p = (n: number) => String(n).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; });
  await expect(page.locator(`[data-day="${today}"]`)).toHaveAttribute("aria-pressed", "true");
  await audit(page, "calendar-empty");

  // A reminder for today at 09:30, through the sheet.
  await page.getByRole("button", { name: "New reminder" }).click();
  const form = page.locator("[data-calendar-form]");
  await form.getByLabel("Reminder", { exact: true }).fill("Call Paul Grant");
  await form.getByLabel("Time").fill("09:30");
  await form.getByLabel(/^Location/).fill("  Main hall  ");
  await audit(page, "calendar-form", "[data-calendar-form]");
  await form.getByRole("button", { name: "Add reminder" }).click();
  await expect(form).toBeHidden();
  const rows = page.getByTestId("calendar-row");
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("Call Paul Grant");
  await expect(rows.first()).toContainText("9:30 AM");
  // The place is trimmed, shown on the row and in the item's sheet.
  await expect(rows.first()).toContainText("9:30 AM · Main hall");
  await expect(page.locator(`[data-day="${today}"]`)).toBeVisible();
  await audit(page, "calendar-day");

  // A prayer prayed today (through the prayer list's own route) shows on today with a check and opens the prayer list.
  const prayer = await (await page.request.post("/api/account/prayers", { headers: { origin: new URL(page.url()).origin }, data: { action: "create", title: "Tanzania outreach" } })).json() as { id: string; version: number };
  expect((await page.request.post("/api/account/prayers", { headers: { origin: new URL(page.url()).origin }, data: { action: "prayed", id: prayer.id, version: prayer.version, day: today } })).ok()).toBe(true);
  await page.reload();
  await expect(rows).toHaveCount(2);
  await expect(rows.filter({ hasText: "Tanzania outreach" })).toContainText("Prayed");
  await audit(page, "calendar-prayer");

  // A second one without a time, for another day of the same week (tomorrow; on a Saturday, yesterday): Week shows both; Day shows the open day only.
  const tomorrow = await page.evaluate((day) => { const d = new Date(`${day}T12:00:00`); d.setDate(d.getDate() + (d.getDay() === 6 ? -1 : 1)); const p = (n: number) => String(n).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; }, today);
  await page.getByRole("button", { name: "New reminder" }).click();
  await form.getByLabel("Reminder", { exact: true }).fill("Prepare Sunday notes");
  await pickDay(form.getByLabel("Date"), tomorrow);
  await form.getByRole("button", { name: "Add reminder" }).click();
  await expect(form).toBeHidden();
  await expect(page.locator(`[data-day="${tomorrow}"]`)).toHaveAttribute("aria-pressed", "true");
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("Prepare Sunday notes");
  await page.getByRole("navigation", { name: "View" }).getByRole("button", { name: "Week" }).click();
  await expect(rows).toHaveCount(3);
  await audit(page, "calendar-week");
  await page.getByRole("navigation", { name: "View" }).getByRole("button", { name: "Day" }).click();

  // The header search finds items on any read day; the ••• sheet holds New reminder.
  await page.getByRole("searchbox", { name: "Search calendar" }).fill("paul");
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("Call Paul Grant");
  await page.getByRole("searchbox", { name: "Search calendar" }).fill("");
  await page.locator("[data-phone-more]").click();
  await expect(page.getByRole("dialog").getByRole("button", { name: "New reminder" })).toBeVisible();
  await page.keyboard.press("Escape");

  // Mark done, kept after a reload; then delete.
  await rows.first().click();
  const detail = page.locator("[data-calendar-detail]");
  await audit(page, "calendar-detail", "[data-calendar-detail]");
  await detail.getByRole("button", { name: "Save bookmark" }).click();
  await expect(detail.getByRole("button", { name: "Remove from Saved" })).toBeVisible();
  expect(((await (await page.request.get("/api/account/pins")).json()) as { pins: { itemType: string }[] }).pins.map((row) => row.itemType)).toEqual(["reminder"]);
  await detail.getByRole("button", { name: "Mark done" }).click();
  await expect(detail).toBeHidden();
  await expect(rows.first().getByRole("img", { name: "Done" })).toBeVisible();
  await page.reload();
  await page.locator(`[data-day="${tomorrow}"]`).click();
  await expect(page.getByTestId("calendar-row").first().getByRole("img", { name: "Done" })).toBeVisible();

  // Desktop: the search box narrows the list to what is typed.
  for (const width of [1280, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const search = page.getByRole("searchbox", { name: "Search calendar" });
    await search.fill("Paul");
    await expect(page.getByTestId("calendar-row").filter({ visible: true })).toHaveCount(1);
    await search.fill("zzzz");
    await expect(page.getByTestId("calendar-row")).toHaveCount(0);
    await search.fill("");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${width} sideways`).toBe(true);
    await page.screenshot({ path: `audit-shots/desktop-search-calendar-row-${width}.png` });
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByTestId("calendar-row").first().click();
  await page.locator("[data-calendar-detail]").getByRole("button", { name: "Remove from calendar" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Remove from calendar" }).click();
  await expect(page.getByText("A free day")).toBeVisible();
  const [from, to] = [today, tomorrow].sort();
  const api = await page.request.get(`/api/account/calendar?from=${from}&to=${to}`);
  expect(((await api.json()) as { reminders: { title: string }[] }).reminders.map((row) => row.title)).toEqual(["Call Paul Grant"]);
  // Another range and a malformed one: the route answers, and refuses a bad range.
  expect((await page.request.get("/api/account/calendar?from=2026-01-01&to=2026-12-31")).status()).toBe(400);

  // Desktop: a reminder and its edit form open as windows in the middle of the screen, not as the phone's drawer at its foot; the edit form's field is "Reminder".
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole("button", { name: "New reminder" }).filter({ visible: true }).first().click();
  await form.getByLabel("Reminder", { exact: true }).fill("Desktop reminder");
  await form.getByRole("button", { name: "Add reminder" }).click();
  await expect(form).toBeHidden();
  await rows.filter({ hasText: "Desktop reminder" }).click();
  const dialog = page.locator("[data-calendar-detail]");
  await expect(dialog).toBeVisible();
  // The shared window: clear of both sides and of the foot of the screen.
  const centred = async (window: Locator) => expect.poll(async () => { const box = await window.boundingBox(); return !!box && box.x > 200 && box.x + box.width < 1240 && box.y > 40 && box.y + box.height < 860; }).toBe(true);
  await centred(dialog);
  await dialog.getByRole("button", { name: "Edit reminder" }).click();
  await expect(form.getByLabel("Reminder", { exact: true })).toHaveValue("Desktop reminder");
  await centred(page.locator("[data-calendar-form]"));
  await audit(page, "calendar-edit-1440", "[data-calendar-form]");
});
