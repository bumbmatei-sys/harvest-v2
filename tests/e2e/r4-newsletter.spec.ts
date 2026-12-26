import { expectToolScreen } from "./helpers/tool-rows";
import { mkdir } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect as base, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { smallTouchTargets } from "./helpers/touch-targets";
import { unifiedNavOn } from "./helpers/unified-nav";

// UI rework R4, Newsletter (the founder's navigation reference, the Newsletter list): flat divided rows with the sky Mail AppTile,
// the campaign name, status badge and schedule line, and trailing actions menu; chips All, Draft, Scheduled, Sent; Create and Sort behind •••.
// Synthetic campaigns only. Screenshots go to R4_SHOTS (default audit-shots/), never committed.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce" });
test.skip(!unifiedNavOn, "the navigation reference pattern ships with the unified menu");
const dir = process.env.R4_SHOTS ?? "audit-shots";

async function scheme(page: Page, mode: "light" | "dark") {
  await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
  await page.evaluate((value) => {
    const root = document.documentElement;
    root.dataset.theme = value;
    root.classList.toggle("dark", value === "dark");
  }, mode);
  await settleForAxe(page);
}

async function audit(page: Page, name: string) {
  for (const mode of ["light", "dark"] as const) {
    await scheme(page, mode);
    expect.soft(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${name} ${mode} sideways scroll`).toBe(true);
    expect.soft(await smallTouchTargets(page, { scope: "[data-shell-content]", heightOnly: true }), `${name} ${mode} targets under 44px`).toEqual([]);
    const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    expect.soft(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), `${name} ${mode} axe`).toEqual([]);
    await page.screenshot({ path: `${dir}/${name}-390-${mode}.png` });
  }
  await scheme(page, "light");
}

test("Newsletter on phones: flat rows, search, chips, Create and Sort behind •••", async ({ page }) => {
  test.setTimeout(300_000);
  await mkdir(dir, { recursive: true });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", {
    headers: { origin },
    data: { name: "Grace Community Church", audience: "church" },
  })).json()).tenantId as string;

  // Seed two synthetic campaigns from the desktop template row.
  await page.setViewportSize({ width: 1280, height: 900 });
  for (const template of ["weekly-update", "event-invite"]) {
    await page.goto(`/workspaces/${tenant}/newsletter/campaigns`);
    await page.locator(`section [data-template="${template}"]`).getByRole("button").click();
    await expect(page).toHaveURL(/\/newsletter\/campaigns\/[0-9a-f-]{36}$/, { timeout: 60_000 });
  }

  // Unified phone layout.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/workspaces/${tenant}/newsletter/campaigns`);
  const main = page.locator("main");
  const list = main.locator("[data-newsletter-phone-rows]");
  const rows = list.locator("[data-campaign-row]");
  await expect(list).toBeVisible();
  await expect(rows).toHaveCount(2);

  const chips = main.getByRole("navigation", { name: "Show newsletters" });
  await expect(main.locator("[data-phone-count]")).toHaveText("2 newsletters");

  await audit(page, "newsletter");
  await expectToolScreen(page, "Newsletter");
  // One choice is no choice: no chip row until a filter is on.
  await expect(main.locator("[data-phone-slot=chips]")).toHaveCount(0);
  // With no chips the first row keeps the reference's 16px under the header band, which ends 12px below the search box.
  const band = (await main.locator("[data-phone-slot=lead]").boundingBox())!, first = (await rows.first().boundingBox())!;
  expect(first.y - (band.y + band.height)).toBeGreaterThanOrEqual(27);

  // The status filter sits behind •••, shows as a chip while it is on, and that chip clears it.
  const filterBy = async (name: string) => { await main.locator("[data-phone-more]").click(); await page.getByRole("dialog").getByRole("button", { name: `Filter: ${name}` }).click(); };
  await filterBy("Sent");
  await expect(rows).toHaveCount(0);
  await chips.getByTestId("tool-filter").click();
  await filterBy("Draft");
  await expect(rows).toHaveCount(2);
  await expect(chips.getByTestId("tool-filter")).toHaveText("Draft");
  await chips.getByTestId("tool-filter").click();
  await expect(rows).toHaveCount(2);

  // No action is lost with the row menu gone: the row's other actions open from the keyboard button or a long press.
  await rows.first().locator("[data-row-options]").press("Enter");
  await expect(page.getByRole("dialog").getByRole("button", { name: "Duplicate" })).toBeVisible();
  await page.keyboard.press("Escape");

  // Search filter.
  const search = main.getByRole("searchbox", { name: "Search newsletters" });
  await search.fill("Weekly");
  await expect(rows).toHaveCount(1);
  await search.fill("");
  await expect(rows).toHaveCount(2);

  // ••• sheet holds Create and Sort actions.
  await main.locator("[data-phone-more]").click();
  const sheet = page.getByRole("dialog");
  await expect(sheet.getByRole("button", { name: "New newsletter" })).toBeVisible();
  await expect(sheet.getByRole("button", { name: "Name" })).toBeVisible();
  await expect(sheet.getByRole("button", { name: "Status" })).toBeVisible();
  await page.keyboard.press("Escape");
});
