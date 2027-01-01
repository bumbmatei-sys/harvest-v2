import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";
import { expect, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { discoverAdmin } from "./helpers/discover";

// The "Harvest team" row of the account menus: only for a person with a staff role, with nothing of it sent to anyone else, and a way back from the team pages.
const trace = /Harvest team|\/platform/;
/** Light and dark pictures for review, taken only when a folder is given, once nothing is moving. */
async function shots(page: Page, name: string) {
  if (!process.env.TEAM_SHOTS) return;
  for (const mode of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
    await page.evaluate((value) => { document.documentElement.dataset.theme = value; document.documentElement.classList.toggle("dark", value === "dark"); }, mode);
    await page.waitForTimeout(900);
    await page.screenshot({ path: `${process.env.TEAM_SHOTS}/${name}-${mode}.png` });
  }
  await page.evaluate(() => { document.documentElement.dataset.theme = "light"; document.documentElement.classList.remove("dark"); });
}

test("the Harvest team row: none for a visitor, a member of the public or a ministry owner; staff get it on a computer and a phone, and a way back", async ({ page }) => {
  test.setTimeout(600_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/sign-in");
  expect(await page.content()).not.toMatch(trace);
  const email = `team-row-${randomUUID()}@example.test`;
  await signIn(page, email);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Church", audience: "church" } })).json()).tenantId as string;
  const home = `/workspaces/${tenant}/home`;
  const openMenu = async () => { await page.goto(home); await expect(page.locator("[data-hydrated=true]")).toBeVisible(); await page.getByRole("button", { name: /account/i }).first().click(); };
  // A ministry's owner: not in the page, not in what the server sends for it, not in the menu.
  await openMenu();
  await expect(page.locator("[data-account-menu]")).toBeVisible();
  await expect(page.locator("[data-extra-row]")).toHaveCount(0);
  expect(await page.content()).not.toMatch(trace);
  const sent = await (await page.request.get(home, { headers: { RSC: "1" } })).text();
  expect(sent).not.toMatch(trace);
  const admin = await discoverAdmin();
  try {
    await admin.grantStaff(email, "admin");
    await openMenu();
    const row = page.locator("[data-account-menu] [data-extra-row]");
    await expect(row).toHaveText("Harvest team");
    const desktopLabels = await page.locator("[data-account-menu] [role='menuitem']").allTextContents();
    expect(desktopLabels.findIndex((text) => text.includes("Settings"))).toBeLessThan(desktopLabels.findIndex((text) => text.includes("Harvest team")));
    expect(desktopLabels.findIndex((text) => text.includes("Harvest team"))).toBeLessThan(desktopLabels.findIndex((text) => text.includes("Help")));
    await shots(page, "menu-computer");
    await row.click();
    await expect(page).toHaveURL(/\/platform\//);
    const back = page.locator("[data-back-to-app]");
    await expect(back).toHaveText("Back to the app");
    await shots(page, "area-computer");
    await back.click();
    await expect(page).not.toHaveURL(/\/platform/);
    // Phone: the account sheet, then the team pages' own menu.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(home);
    await expect(page.locator("[data-hydrated=true]")).toBeVisible();
    await page.locator("[data-phone-account]").click();
    const sheetRow = page.locator("[data-phone-account-sheet] [data-extra-row]");
    await expect(sheetRow).toHaveText("Harvest team");
    const phoneLabels = await page.locator("[data-phone-account-sheet] :is(a, button)").allTextContents();
    expect(phoneLabels.findIndex((text) => text.includes("Settings"))).toBeLessThan(phoneLabels.findIndex((text) => text.includes("Harvest team")));
    expect(phoneLabels.findIndex((text) => text.includes("Harvest team"))).toBeLessThan(phoneLabels.findIndex((text) => text.includes("Help")));
    expect((await sheetRow.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await shots(page, "menu-phone");
    await sheetRow.click();
    await expect(page).toHaveURL(/\/platform\//);
    await page.getByRole("button", { name: "Open the menu" }).click();
    await expect(back).toBeVisible();
    expect((await back.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await shots(page, "area-phone");
    await back.click();
    await expect(page).not.toHaveURL(/\/platform/);
  } finally { await admin.end(); }
});
