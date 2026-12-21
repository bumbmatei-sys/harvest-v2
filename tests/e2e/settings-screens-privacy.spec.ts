import { mkdirSync } from "node:fs";
import { expect as check, test, type Page } from "./helpers/test";
import AxeBuilder from "@axe-core/playwright";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

// Settings phase 2: Privacy (Personal data screen) and Security (sign-in email opens its screen, sign out). 390 px screenshots when HARVEST_SHOTS_DIR is set.
test.use({ actionTimeout: 20_000, reducedMotion: "reduce", viewport: { width: 390, height: 844 } });
const expect = check.configure({ timeout: 30_000 });
const shots = process.env.HARVEST_SHOTS_DIR;
const headers = { origin };
const dialog = (page: Page) => page.getByRole("dialog", { name: "Settings", exact: true });
const content = (page: Page) => dialog(page).locator("[data-settings-content]");

async function open(page: Page, tenant: string, key: string) {
  await page.goto(`/workspaces/${tenant}/crm/people?settings=${key}`);
  await expect(page.locator("[data-hydrated=true]")).toBeVisible();
  await expect(dialog(page)).toBeVisible();
  await expect(content(page).locator('[data-slot="skeleton"], [aria-busy="true"]')).toHaveCount(0);
}
async function audit(page: Page, name: string, scheme: string) {
  await settleForAxe(page);
  expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations, `${name} ${scheme}`).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} ${scheme} horizontal scroll`).toBe(true);
  if (shots) { mkdirSync(shots, { recursive: true }); await page.screenshot({ path: `${shots}/settings-${name}-390-${scheme}.png`, animations: "disabled" }); }
}

for (const scheme of ["light", "dark"] as const) {
  test(`Privacy and Security pass axe, and the sign-in email row opens its screen, ${scheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    const email = await signIn(page);
    const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
    await open(page, tenant, "privacy");
    await expect(content(page).getByRole("heading", { name: "Your information" })).toBeVisible();
    await audit(page, "privacy", scheme);
    await content(page).getByRole("button", { name: "Personal data" }).click();
    await expect(page).toHaveURL(/settings=privacy(%2F|\/)data/);
    await expect(content(page).getByRole("heading", { name: "Your personal information" })).toBeVisible();
    await expect(content(page).getByRole("button", { name: /^Download my data/ })).toContainText("JSON");
    await expect(content(page).getByRole("heading", { name: "Account actions" })).toBeVisible();
    await expect(content(page).getByRole("link", { name: "Delete account" })).toHaveAttribute("href", "/account/delete");
    await audit(page, "privacy-data", scheme);
    await open(page, tenant, "security");
    await expect(content(page).getByRole("button", { name: "Sign out", exact: true })).toBeVisible();
    await expect(content(page).getByRole("button", { name: "Sign out everywhere" })).toBeVisible();
    await audit(page, "security", scheme);
    await content(page).getByRole("button", { name: new RegExp(`^Sign-in email.*${email.replace(/[.+]/g, "\\$&")}`) }).click();
    await expect(page).toHaveURL(/settings=account(%2F|\/)email/);
    await expect(content(page).getByRole("heading", { name: "Email address" })).toBeVisible();
  });
}
