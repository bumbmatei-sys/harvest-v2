import { expectToolScreen } from "./helpers/tool-rows";
import { mkdir } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { expect as base, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { smallTouchTargets } from "./helpers/touch-targets";
import { unifiedNavOn } from "./helpers/unified-nav";

// The Website tool's first screen on phones: the public ministry page, Link in bio and the Journal. Synthetic data only; screenshots go to
// audit-shots/, never committed.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce" });
test.skip(!unifiedNavOn, "the navigation reference pattern ships with the unified menu");
const dir = process.env.R4_SHOTS ?? "audit-shots";

async function audit(page: Page, name: string) {
  for (const mode of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
    await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, mode);
    await settleForAxe(page);
    expect.soft(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${name} ${mode} sideways scroll`).toBe(true);
    expect.soft(await smallTouchTargets(page, { scope: "[data-shell-content]", heightOnly: true }), `${name} ${mode} targets under 44px`).toEqual([]);
    const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    expect.soft(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), `${name} ${mode} axe`).toEqual([]);
    await page.screenshot({ path: `${dir}/${name}-390-${mode}.png` });
  }
}

test("Website on phones: the ministry page, Link in bio and the Journal, each opening its screen", async ({ page }) => {
  test.setTimeout(300_000);
  await mkdir(dir, { recursive: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const root = `/workspaces/${tenant}`, main = page.locator("main"), rows = main.locator("[data-website-row]");

  // One list: the phone's Website address leads to Publish > Pages.
  await page.goto(`${root}/site`);
  await expect(page).toHaveURL(new RegExp(`${root}/pages$`));
  await expect(rows).toHaveCount(3);
  // Where "Your page" is on it is the one public page, first; the second row is the profile kept in Settings (as on Publish > Pages).
  await expect(rows.nth(0)).toContainText("Your pageDraft");
  await expect(rows.nth(1)).toContainText("Church profileDraft");
  // No zero: an empty Journal says nothing under its name.
  await expect(rows.nth(2)).toHaveText("Journal");
  await audit(page, "website");
  await expectToolScreen(page, "Website");

  await main.getByRole("searchbox", { name: "Search website…" }).fill("journal");
  await expect(rows).toHaveCount(1);
  await main.getByRole("searchbox", { name: "Search website…" }).fill("");

  await page.goto(`${root}/site`);
  await main.locator('[data-website-row="page"] a').click();
  await expect(page).toHaveURL(new RegExp(`${root}/pages\\?settings=ministry(%2F|/)church$`));

  for (const [id, path] of [["bio", "link-in-bio"], ["journal", "blog"]] as const) {
    await page.goto(`${root}/site`);
    await main.locator(`[data-website-row="${id}"] a`).click();
    await expect(page).toHaveURL(new RegExp(`${root}/${path}$`));
  }

  // Recent: the newest edit first (opening Your page above made it), the profile, which keeps no edit time, last.
  await page.goto(`${root}/site`);
  await main.getByRole("button", { name: "Recent", exact: true }).click();
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(0)).toContainText("Your page");
  await expect(rows.nth(2)).toContainText("Church profile");
  await main.getByRole("button", { name: "All", exact: true }).click();
  await expect(rows.nth(0)).toContainText("Your page");

  // The same list on a desktop, with its title.
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${root}/pages`);
  await expect(page.getByRole("heading", { level: 1, name: "Pages" })).toBeVisible();
  await expect(rows).toHaveCount(3);
  await expect(page.locator("[data-website-hub] [data-phone-more]")).toBeHidden();
  await page.screenshot({ path: `${dir}/website-1440.png` });
});
