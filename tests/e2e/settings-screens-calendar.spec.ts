import { mkdirSync } from "node:fs";
import { expect as check, test, type Page } from "./helpers/test";
import AxeBuilder from "@axe-core/playwright";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

// Settings phase 2: Calendar sync (switch, private link with copy, reset, turn off). 390 px screenshots when HARVEST_SHOTS_DIR is set.
test.use({ actionTimeout: 20_000, reducedMotion: "reduce", viewport: { width: 390, height: 844 } });
const expect = check.configure({ timeout: 30_000 });
const shots = process.env.HARVEST_SHOTS_DIR;
const headers = { origin };
const dialog = (page: Page) => page.getByRole("dialog", { name: "Settings", exact: true });
const content = (page: Page) => dialog(page).locator("[data-settings-content]");

async function audit(page: Page, name: string, scheme: string) {
  await settleForAxe(page);
  expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations, `${name} ${scheme}`).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} ${scheme} horizontal scroll`).toBe(true);
  if (shots) { mkdirSync(shots, { recursive: true }); await page.screenshot({ path: `${shots}/settings-${name}-390-${scheme}.png`, animations: "disabled" }); }
}

for (const scheme of ["light", "dark"] as const) {
  test(`Calendar sync turns on, resets and turns off, and passes axe, ${scheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await signIn(page);
    const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
    await page.goto(`/workspaces/${tenant}/crm/people?settings=calendar`);
    await expect(page.locator("[data-hydrated=true]")).toBeVisible();
    await expect(dialog(page)).toBeVisible();
    const sync = content(page).getByRole("switch", { name: "Calendar sync" });
    await expect(sync).toBeEnabled();
    await expect(sync).not.toBeChecked();
    await expect(content(page).getByText("Anyone with your private subscription link could see the events it contains.")).toBeVisible();
    await sync.click();
    await expect(sync).toBeChecked();
    const link = content(page).locator("[data-calendar-url]");
    await expect(link).toBeVisible();
    const first = await link.getAttribute("data-calendar-url");
    expect(first).toMatch(/^https?:\/\//);
    await expect(content(page).getByRole("link", { name: "Add to calendar" })).toHaveCount(0);
    await expect(content(page).getByText("Use a private calendar link.")).toBeVisible();
    await audit(page, "calendar", scheme);
    await content(page).getByRole("button", { name: "Reset private link" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Reset link", exact: true }).click();
    await expect.poll(async () => link.getAttribute("data-calendar-url")).not.toBe(first);
    await sync.click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Turn off", exact: true }).click();
    await expect(sync).not.toBeChecked();
    await expect(link).toHaveCount(0);
    expect(((await (await page.request.get("/api/account/community-calendar")).json()) as { active: boolean }).active).toBe(false);
  });
}
