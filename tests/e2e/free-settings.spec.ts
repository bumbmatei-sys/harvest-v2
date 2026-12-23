import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect as check, test, type Page } from "./helpers/test";
import { signIn, origin } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

// The free app's Settings is the ministry app's pop-up with the person's own rows. On a desktop the rail's profile button is the account menu:
// switch between a ministry and the personal app, Settings, Help and sign out. Pictures go to audit-shots; never committed.
const expect = check.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce", viewport: { width: 390, height: 844 } });
const shots = process.env.HARVEST_SHOTS_DIR ?? "audit-shots";

async function audit(page: Page, name: string, width: 390 | 1440) {
  mkdirSync(shots, { recursive: true });
  for (const theme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
    await page.evaluate((value) => { const html = document.documentElement; html.dataset.theme = value; html.classList.toggle("dark", value === "dark"); }, theme);
    await settleForAxe(page);
    expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), `${name} ${theme}`).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} ${theme} sideways scroll`).toBe(true);
    if (width === 390 || theme === "light") await page.screenshot({ path: `${shots}/${name}-${width}-${theme}.png`, animations: "disabled" });
  }
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.evaluate(() => { const html = document.documentElement; html.dataset.theme = "light"; html.classList.remove("dark"); });
}
const settings = (page: Page) => page.getByRole("dialog", { name: "Settings", exact: true });
const hydrated = (page: Page) => page.waitForFunction(() => { const node = document.querySelector("main"); return !!node && Object.keys(node).some((key) => key.startsWith("__reactFiber")); });

test("free app Settings on a phone and the desktop account menu", async ({ page }) => {
  test.setTimeout(600_000);
  await signIn(page, `free-settings-${randomUUID()}@example.invalid`);
  // Onboarding done, so Home opens instead of the welcome steps.
  expect((await page.request.post("/api/account/onboarding", { headers: { origin }, data: { action: "save", name: "Grace Member", locale: null, cityRegion: null } })).ok()).toBe(true);

  // Phone: the account sheet's Settings row opens the pop-up where the person is.
  await page.goto("/account/welcome");
  await hydrated(page);
  await page.getByRole("button", { name: "Your account", exact: true }).click();
  await page.getByRole("button", { name: /^Settings/ }).click();
  await expect(settings(page)).toBeVisible();
  await expect(page).toHaveURL(/\/account\/welcome\?settings=home/);
  for (const id of ["profile", "account", "appearance", "notifications", "privacy", "security", "personal-data", "ministries", "purchases", "help", "sign-out", "delete-account"])
    await expect(settings(page).locator(`[data-settings-row="${id}"]`), id).toBeVisible();
  await expect(settings(page).locator('[data-settings-group="ministry"]')).toHaveCount(0);
  // A row whose page works is a link to it, never "Coming soon".
  await expect(settings(page).locator('[data-settings-row="purchases"]')).not.toContainText("Coming soon");
  await expect(settings(page).locator('a[href="/account/purchases"]')).toBeVisible();
  await audit(page, "free-settings", 390);

  // Desktop: the rail's Profile page offers Settings, and that opens the same pop-up (it holds Help and the ministries too).
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/account/profile");
  await hydrated(page);
  await page.locator("[data-profile-shortcuts]").getByRole("link", { name: "Settings", exact: true }).click();
  await expect(settings(page).getByRole("navigation", { name: "Settings sections" })).toBeVisible();
  await audit(page, "free-settings", 1440);
  await settings(page).getByRole("navigation", { name: "Settings sections" }).getByRole("button", { name: "Help and support", exact: true }).click();
  await expect(settings(page).getByRole("heading", { name: "Help and support", level: 2 })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(settings(page)).toHaveCount(0);

  // With a ministry, Settings opens it, and the ministry's menu comes back to the personal app and offers Help.
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  await page.goto("/account/profile?settings=ministries");
  await hydrated(page);
  await settings(page).getByRole("button", { name: /Grace Community Church/ }).click();
  await settings(page).getByRole("link", { name: "Open ministry" }).click();
  await expect(page).toHaveURL(new RegExp(`/workspaces/${tenant}`));
  await expect(page.locator("[data-hydrated=true]").first()).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Account menu" }).first().click();
  const menu = page.locator("[data-account-menu]");
  await expect(menu).toContainText("Personal account");
  await expect(menu.getByRole("menuitem", { name: /^Help and support/ })).toBeVisible();
  await menu.getByRole("menuitem", { name: /Personal app/ }).click();
  await expect(page).toHaveURL(/\/account\/welcome/);
});

test("free app: Home, account, Settings and Back lands on Home", async ({ page }) => {
  test.setTimeout(300_000);
  await signIn(page, `free-settings-back-${randomUUID()}@example.invalid`);
  expect((await page.request.post("/api/account/onboarding", { headers: { origin }, data: { action: "save", name: "Grace Member", locale: null, cityRegion: null } })).ok()).toBe(true);
  await page.goto("/account/welcome");
  await hydrated(page);
  await page.getByRole("button", { name: "Your account", exact: true }).click();
  await page.getByRole("button", { name: /^Settings/ }).click();
  await expect(settings(page)).toBeVisible();
  await settings(page).locator('[data-settings-row="appearance"]').click();
  await expect(page).toHaveURL(/settings=appearance/);
  // The browser's Back steps out of the section, then out of Settings, onto Home.
  await page.goBack();
  await expect(page).toHaveURL(/settings=home/);
  await page.goBack();
  await expect(settings(page)).toHaveCount(0);
  await expect(page).toHaveURL(/\/account\/welcome$/);
  // And so does the pop-up's own Close.
  await page.getByRole("button", { name: "Your account", exact: true }).click();
  await page.getByRole("button", { name: /^Settings/ }).click();
  await settings(page).getByTestId("settings-top-bar").getByRole("button", { name: "Close", exact: true }).click();
  await expect(settings(page)).toHaveCount(0);
  await expect(page).toHaveURL(/\/account\/welcome$/);
});
