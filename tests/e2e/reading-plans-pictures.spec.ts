import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { expect as base, test, type Page } from "./helpers/test";
import { database, seedPlans, signInHere } from "./helpers/reading-plans";
import { settleForAxe } from "./helpers/settle";

// The reading plan screens with twelve made-up plans. It walks the screens on every run and writes their pictures only with HARVEST_E2E_SHOTS set
// (to audit-shots/, never committed): 390 light and dark, and Find, the plan page, the overview, the reading and day done also at 1440. The ministry editor and staff
// review pictures are taken by reading-plan-editor-phone and reading-plan-staff.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce", viewport: { width: 390, height: 844 } });
const shots = Boolean(process.env.HARVEST_E2E_SHOTS), dir = process.env.PLAN_SHOTS ?? "audit-shots";

async function picture(page: Page, name: string, wide = false) {
  if (!shots) return;
  for (const width of wide ? [390, 1440] : [390]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    for (const mode of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
      await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, mode);
      await settleForAxe(page);
      await page.screenshot({ path: `${dir}/plans-design-${name}-${width}-${mode}.png` });
    }
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.evaluate(() => { const root = document.documentElement; root.dataset.theme = "light"; root.classList.remove("dark"); });
}

test("reading plans: the screens, with made-up plans", async ({ page }) => {
  test.setTimeout(420_000);
  if (shots) await mkdir(dir, { recursive: true });
  // Plain names, as a reader would see them. For pictures, plans other specs left published are put away (this run's test database only).
  const ids = await seedPlans(""), planId = ids["Peace in the storm"];
  if (shots) await database((admin) => admin.query("update reading_plans set published = null, status = 'draft' where published is not null and id <> all($1::uuid[])", [Object.values(ids)]));

  // Signed in from the start, so the desktop pictures show the sidebar a person sees.
  await page.goto(`/sign-in?next=${encodeURIComponent("/bible/plans")}`);
  await signInHere(page, `plans-${randomUUID()}@example.test`);
  await expect(page.getByRole("heading", { name: "Plans", exact: true })).toBeVisible();
  await expect(page.locator("[data-plan-featured]")).toBeVisible();
  await picture(page, "find", true);
  await page.goto(`/bible/plans/${planId}`);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Peace in the storm");
  await picture(page, "plan-page", true);

  await page.goto(`/bible/plans/${planId}/start`);
  await expect(page.getByRole("button", { name: "Start plan" })).toBeVisible();
  await picture(page, "start");
  await page.getByRole("button", { name: "Start plan" }).click();
  await expect(page.getByText("Day 1 of 3")).toBeVisible();
  await picture(page, "overview", true);

  await page.getByRole("link", { name: "Start reading" }).click();
  await expect(page.locator("[data-plan-part]").nth(2)).toHaveAttribute("data-ready", "true");
  await picture(page, "reading", true);
  const next = page.getByRole("button", { name: "Next part" });
  await next.press("Enter");
  await expect(page.locator("[data-plan-reader] header h1")).toHaveText("Psalm 117:1–2");
  await picture(page, "reading-passage");
  await next.press("Enter");
  await next.press("Enter");
  await expect(page.locator("[data-plan-day-done]")).toBeVisible();
  // The long devotional's end was skipped over by the buttons, so the day is marked here.
  const mark_ = page.getByRole("button", { name: "Mark day read" });
  await expect(mark_.or(page.getByRole("link", { name: "Continue to day 2" }))).toBeVisible();
  if (await mark_.isVisible()) await mark_.click();
  await expect(page.getByRole("link", { name: "Continue to day 2" })).toBeVisible();
  await picture(page, "day-done", true);

  await page.goto(`/bible/plans/${planId}/settings`);
  await expect(page.getByRole("switch", { name: "Reminder" })).toBeVisible();
  await picture(page, "settings");
});
