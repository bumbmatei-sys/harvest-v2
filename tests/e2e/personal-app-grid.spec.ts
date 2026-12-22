import { mkdir } from "node:fs/promises";
import { expect as base, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

// Personal app grid links (navigation reference, Personal: Home · Discover · Connect · [last tool ▾]): the dock's Connect opens the person's chats and the grid's
// Saved, Prayer, Churches, My communities and Calendar tiles open their real screens. The test server runs with every screen gate open; the closed gates are
// covered by tests/unit/phone-apps.test.ts. Synthetic data only. Screenshots go to R5_SHOTS (default audit-shots/), never committed.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce" });
const dir = process.env.R5_SHOTS ?? "audit-shots", headers = { origin };
const dock = (page: Page) => page.locator("[data-app-dock]"), grid = (page: Page) => page.locator("[data-app-grid]");

async function scheme(page: Page, mode: "light" | "dark") {
  await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
  await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, mode);
}
async function shots(page: Page, name: string) {
  for (const mode of ["light", "dark"] as const) {
    await scheme(page, mode); await settleForAxe(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${name} ${mode} sideways scroll`).toBe(true);
    await page.screenshot({ path: `${dir}/${name}-${mode}.png` });
  }
  await scheme(page, "light");
}
async function openGrid(page: Page) {
  const tools = dock(page).getByRole("button", { name: "Open applications" });
  // The dock is drawn by the server: a tap before React has attached it does nothing, and the dev server is slow to send the script.
  await expect.poll(() => tools.evaluate((el) => Object.keys(el).some((key) => key.startsWith("__reactProps")))).toBe(true);
  await tools.click();
  await expect(grid(page)).toBeVisible();
}

test("personal grid: Connect, Saved, Prayer, Churches, My communities and Calendar open their real screens", async ({ page }) => {
  test.setTimeout(300_000);
  await mkdir(dir, { recursive: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  expect((await page.request.post("/api/account/onboarding", { headers, data: { action: "save", name: "Paul Grant", locale: null, cityRegion: null } })).ok()).toBe(true);
  await page.goto("/account/welcome");
  await expect(dock(page)).toBeVisible();

  // The dock: Home, Discover and Connect (the person's chats, not the communities list).
  await expect(dock(page).getByRole("link", { name: "Connect" })).toHaveAttribute("href", "/account/connect");
  await openGrid(page);
  const labels = (await grid(page).locator("li").allInnerTexts()).map((text) => text.trim());
  expect(labels).toEqual(["Bible", "Library", "Learning", "Notes", "Saved", "Events", "Serving", "Prayer", "Churches", "My communities", "Calendar", "Settings"]);
  await expect(grid(page).getByRole("button", { name: "Serving, coming soon" })).toBeDisabled();
  // Phone rules: 44px tap targets and at least 12px text in the grid.
  for (const box of await grid(page).locator("a, button").evaluateAll((nodes) => nodes.map((n) => n.getBoundingClientRect().height))) expect(box).toBeGreaterThanOrEqual(44);
  const sizes = await grid(page).locator("[data-app-label]").evaluateAll((nodes) => nodes.map((n) => parseFloat(getComputedStyle(n).fontSize)));
  expect(sizes.length).toBe(12);
  for (const size of sizes) expect(size).toBeGreaterThanOrEqual(12);
  await shots(page, "personal-grid-390");
  await page.keyboard.press("Escape");

  const routes = [["Saved", "/account/saved"], ["Prayer", "/account/prayer"], ["Churches", "/account/churches"], ["My communities", "/account/communities"], ["Calendar", "/account/calendar"]] as const;
  for (const [name, path] of routes) {
    await page.goto("/account/welcome");
    await openGrid(page);
    const tile = grid(page).getByRole("link", { name, exact: true });
    await expect(tile).toHaveAttribute("href", path);
    await tile.click();
    await expect(page).toHaveURL(new RegExp(`${path}$`));
    expect((await page.request.get(path)).status(), name).toBe(200);
    // Screens that draw the personal dock mark their own tile as open.
    if (name !== "Saved") {
      await openGrid(page);
      await expect(grid(page).getByRole("link", { name, exact: true })).toHaveAttribute("aria-current", "page");
      await page.keyboard.press("Escape");
    }
  }

  // Connect from the dock opens the chats screen and marks Connect as the open destination.
  await page.goto("/account/welcome");
  await dock(page).getByRole("link", { name: "Connect" }).click();
  await expect(page).toHaveURL(/\/account\/connect$/);
  await expect(dock(page).getByRole("link", { name: "Connect" })).toHaveAttribute("aria-current", "page");
  await shots(page, "personal-connect-390");

  // Desktop keeps its own rail; the phone dock is hidden.
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/account/welcome");
  await expect(dock(page)).toBeHidden();
  await shots(page, "personal-home-1280");
});
