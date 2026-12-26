import { mkdir } from "node:fs/promises";
import { expect as baseExpect, test, type Page } from "./helpers/test";
import AxeBuilder from "@axe-core/playwright";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

// Book a meeting, the team's screens, on a computer and a phone. Synthetic data only.
const expect = baseExpect.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, reducedMotion: "reduce" });
const shots = process.env.HARVEST_E2E_SHOTS ?? "docs/screenshots/bookings-team";
async function check(page: Page, name: string) {
  await page.mouse.move(0, 0);
  await settleForAxe(page);
  expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations, name).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} scrolls sideways`).toBe(true);
  await page.screenshot({ path: `${shots}/${name}.png`, animations: "disabled" });
}
const hydrated = (page: Page) => page.waitForFunction(() => { const field = document.querySelector("[data-bookings] button, [data-booking-editor] button"); return !!field && Object.keys(field).some((key) => key.startsWith("__reactProps")); });

test("a member sets their times and makes a meeting", async ({ page }) => {
  test.setTimeout(900_000);
  await mkdir(shots, { recursive: true });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Church", audience: "church" } })).json()).tenantId as string;
  const base = `/workspaces/${tenant}/bookings`, api = `/api/workspaces/${tenant}/booking`;

  await page.goto(base, { timeout: 120_000 });
  await hydrated(page);
  await expect(page.getByRole("heading", { name: "Bookings", level: 1 })).toBeVisible();
  await expect(page.getByText("No meetings yet")).toBeVisible();
  await page.getByRole("switch", { name: "Show me on the public page" }).click();
  await expect.poll(async () => (await (await page.request.get(api)).json()).me.offered).toBe(true);
  await page.getByRole("switch", { name: "Saturday" }).click();
  await expect.poll(async () => (await (await page.request.get(api)).json()).me.hours[5].length).toBe(1);
  await page.locator("[data-booking-add-off]").click();
  await page.getByLabel("First day").fill("2027-12-24");
  await page.getByLabel("Name (optional)").fill("Christmas");
  await page.locator("[data-booking-save-off]").click();
  await expect(page.getByText("Christmas", { exact: true })).toBeVisible();

  await page.getByRole("link", { name: "New meeting" }).first().click();
  await expect(page).toHaveURL(new RegExp(`${base}/meetings/new$`), { timeout: 90_000 });
  await hydrated(page);
  await page.getByRole("button", { name: "Create meeting" }).first().click();
  await expect(page.getByText("Give it a name.")).toBeVisible();
  await page.getByLabel("Name", { exact: true }).fill("Talk and pray");
  await page.getByLabel("Address").fill("12 Garden Street");
  await check(page, "editor-1440");
  await page.getByRole("button", { name: "Create meeting" }).first().click();
  await expect(page).toHaveURL(new RegExp(`${base}\\?tab=meetings$`), { timeout: 90_000 });
  await expect(page.locator("[data-booking-kind]")).toContainText("Talk and pray");
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await check(page, `list-1440-${scheme}`);
  }

  await page.setViewportSize({ width: 390, height: 844 });
  for (const [tab, name] of [["", "booked"], ["?tab=meetings", "meetings"], ["?tab=times", "times"]] as const) {
    await page.goto(`${base}${tab}`);
    await hydrated(page);
    await check(page, `${name}-390`);
  }
  await page.goto(`${base}?tab=meetings`);
  await page.locator("[data-booking-kind]").click();
  await hydrated(page);
  await page.getByRole("radio", { name: "Video" }).click();
  await page.getByLabel("Your meeting link").fill("http://not-safe.example");
  await page.locator("[data-booking-save]").click();
  await expect(page.getByText("Use a link that starts with https://")).toBeVisible();
  await page.getByLabel("Your meeting link").fill("https://meet.example.org/room");
  await check(page, "video-390");
  await page.locator("[data-booking-save]").click();
  await expect(page).toHaveURL(new RegExp(`${base}\\?tab=meetings$`), { timeout: 90_000 });
  await expect(page.locator("[data-booking-kind]")).toContainText("by video");
  expect(errors).toEqual([]);
});
