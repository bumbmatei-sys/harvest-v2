import { expect, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import type { Page } from "@playwright/test";

// What the founder saw on an Android phone (26 December 2026): one Help from every way in, and system bars in the header's colour. Synthetic data only.
const shots = process.env.FOUNDER_SHOTS;
const help = (page: Page) => page.locator("[data-settings-screen=help]");

async function fromTheAccountMenu(page: Page, at: string, opener: string) {
  await page.goto(at, { timeout: 180_000 });
  const menu = page.getByRole("dialog").filter({ has: page.getByRole("link", { name: /^Help/ }) });
  await expect(async () => { await page.locator(opener).locator("visible=true").first().click(); await expect(menu).toBeVisible({ timeout: 3_000 }); }).toPass({ timeout: 90_000 });
  await menu.getByRole("link", { name: /^Help/ }).click();
  await expect(help(page).getByRole("button", { name: "Report a problem" })).toBeVisible({ timeout: 90_000 });
  await page.getByTestId("settings-back-bar").getByRole("button").first().click();
  await expect(help(page)).toHaveCount(0);
  await expect(page).toHaveURL(new RegExp(`${at}$`));
}

const themeColour = (page: Page) => page.evaluate(() => document.querySelector('meta[name="theme-color"]')?.getAttribute("content") ?? "");
const headerColour = (page: Page) => page.evaluate(() => {
  const canvas = document.createElement("canvas"); canvas.width = canvas.height = 1;
  const c = canvas.getContext("2d")!; c.fillStyle = getComputedStyle(document.querySelector<HTMLElement>(".phone-header-curve")!).backgroundColor; c.fillRect(0, 0, 1, 1);
  return `#${[...c.getImageData(0, 0, 1, 1).data].slice(0, 3).map((v) => v.toString(16).padStart(2, "0")).join("")}`;
});

test("Help is one screen, with and without a ministry, and Back returns to where the person was", async ({ page }) => {
  test.setTimeout(600_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  await fromTheAccountMenu(page, "/account/notes", "[data-free-account]");
  await page.goto("/account/help");
  await expect(page).toHaveURL(/\/account\/profile\?settings=help/);
  await expect(help(page).getByRole("button", { name: "Suggest an improvement" }).or(help(page).getByRole("button", { name: "Report a problem" })).first()).toBeVisible();
  for (const scheme of ["light", "dark"] as const) { await page.emulateMedia({ colorScheme: scheme }); if (shots) { await page.reload(); await expect(help(page)).toBeVisible(); await page.waitForTimeout(1500); await page.screenshot({ path: `${shots}/help-${scheme}.png` }); } }
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Church", audience: "church" } })).json()).tenantId as string;
  await fromTheAccountMenu(page, `/workspaces/${tenant}/home`, "[data-phone-account]");
});

test("the system bars follow the header: light, dark and another theme", async ({ page }) => {
  test.setTimeout(600_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Church", audience: "church" } })).json()).tenantId as string;
  await page.goto(`/workspaces/${tenant}/home`, { timeout: 180_000 });
  const seen: string[] = [];
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.reload();
    await expect.poll(async () => (await themeColour(page)) === (await headerColour(page))).toBe(true);
    seen.push(await themeColour(page));
    if (shots) await page.screenshot({ path: `${shots}/bars-${scheme}.png` });
  }
  expect(seen[0]).not.toBe(seen[1]);
  // Another palette, chosen while the page is open.
  await page.evaluate(() => { document.documentElement.dataset.brandTheme = "terracotta"; });
  await expect.poll(async () => { const now = await themeColour(page); return now === (await headerColour(page)) && now !== seen[1]; }).toBe(true);
  expect((await (await page.request.get("/manifest.webmanifest")).json()).theme_color).not.toBe("#186ee8");
});
