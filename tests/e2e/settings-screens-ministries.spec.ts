import { mkdirSync } from "node:fs";
import { expect as check, test, type Page } from "./helpers/test";
import AxeBuilder from "@axe-core/playwright";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

// Settings phase 2: My ministries (the list, a Membership screen, Leave). 390 px screenshots when HARVEST_SHOTS_DIR is set.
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
  test(`My ministries and Membership pass axe, ${scheme}`, async ({ page, browser }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await signIn(page);
    const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
    await open(page, tenant, "ministries");
    await expect(content(page).getByText("Your personal account belongs to you, even when you serve in several ministries.")).toBeVisible();
    await expect(content(page).getByRole("button", { name: /^Grace Community Church/ })).toContainText("Owner");
    await audit(page, "ministries", scheme);
    await content(page).getByRole("button", { name: /^Grace Community Church/ }).click();
    await expect(page).toHaveURL(/settings=ministries(%2F|\/)membership(%2F|\/)/);
    await expect(content(page).getByText("Transfer ownership before leaving this ministry.")).toBeVisible();
    await expect(content(page).getByRole("button", { name: "Leave ministry" })).toHaveCount(0);
    await expect(content(page).getByRole("link", { name: "Open ministry settings" })).toHaveAttribute("href", `/workspaces/${tenant}/home?settings=ministry`);
    await expect(page.getByTestId("settings-back-bar").getByRole("heading", { name: "Grace Community Church" })).toBeVisible();
    await audit(page, "ministries-membership", scheme);
    if (scheme === "dark") return;
    // A member can leave: a second person joins as a member, opens the membership and leaves.
    const context = await browser.newContext({ baseURL: origin, viewport: { width: 390, height: 844 }, reducedMotion: "reduce" }), member = await context.newPage();
    const email = await signIn(member);
    expect((await page.request.put(`/api/workspaces/${tenant}/members`, { headers, data: { email, role: "member" } })).status()).toBe(200);
    await open(member, tenant, "ministries");
    await content(member).getByRole("button", { name: /^Grace Community Church/ }).click();
    await expect(content(member).getByRole("button", { name: "Leave ministry" })).toBeVisible();
    await content(member).getByRole("button", { name: "Leave ministry" }).click();
    await member.getByRole("alertdialog").getByRole("button", { name: "Leave", exact: true }).click();
    await expect.poll(async () => ((await (await page.request.get(`/api/workspaces/${tenant}/access`)).json()) as { email: string }[]).some((entry) => entry.email === email)).toBe(false);
    await context.close();
  });
}
