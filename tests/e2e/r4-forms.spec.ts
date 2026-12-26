import { expectToolScreen } from "./helpers/tool-rows";
import { mkdir } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect as base, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { smallTouchTargets } from "./helpers/touch-targets";
import { unifiedNavOn } from "./helpers/unified-nav";

// UI rework R4, Forms (the founder's navigation reference, the Forms tool list): flat hairline-divided rows with the Forms app tile,
// title, status badge and "N fields · N responses" line, star and row menu; search, chips All / Published / Draft, Sort behind •••.
// Synthetic ministry and forms only. Screenshots go to R4_SHOTS (default audit-shots/), never committed.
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

test("Forms on unified phones: flat rows, search, chips, Sort behind •••", async ({ page }) => {
  test.setTimeout(300_000);
  await mkdir(dir, { recursive: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", {
    headers: { origin },
    data: { name: "Grace Community Church", audience: "church" },
  })).json()).tenantId as string;

  for (const template of ["prayer", "event"] as const) {
    expect((await page.request.post(`/api/workspaces/${tenant}/crm/forms`, {
      headers: { origin },
      data: { template, destination: { type: "people" } },
    })).status()).toBe(201);
  }

  await page.goto(`/workspaces/${tenant}/crm/forms`);
  const main = page.locator("main");
  const list = main.locator("[data-forms-phone-rows]");
  const rows = list.locator("[data-form-row]");
  await expect(list).toBeVisible();
  await expect(rows).toHaveCount(2);
  await expect(main.locator("[data-phone-count]")).toContainText("2 forms");
  await expect(rows.first()).toContainText(/\d+ fields? · \d+ responses?/);

  const chips = main.getByRole("navigation", { name: "Show" });
  await expect(chips.getByRole("button")).toHaveText(["All", "Recent", "Favorites"]);

  await audit(page, "forms");
  await expectToolScreen(page, "Forms");

  // The state filter sits behind •••, shows as a chip while it is on, and that chip clears it.
  const filterBy = async (name: string) => { await main.locator("[data-phone-more]").click(); await page.getByRole("dialog").getByRole("button", { name: `Filter: ${name}` }).click(); };
  await filterBy("Published");
  await expect(rows).toHaveCount(0);
  await chips.getByTestId("tool-filter").click();
  await filterBy("Draft");
  await expect(rows).toHaveCount(2);
  await chips.getByTestId("tool-filter").click();

  // The star stays reachable: a long press (or this keyboard button) opens the row's actions, and Favorites shows what is starred.
  await chips.getByRole("button", { name: "Favorites" }).click();
  await expect(rows).toHaveCount(0);
  await chips.getByRole("button", { name: "All" }).click();
  const title = (await rows.first().getByRole("link").locator("[data-slot=item-title]").innerText()).trim();
  await rows.first().locator("[data-row-options]").press("Enter");
  await page.getByRole("dialog").getByRole("button", { name: `Add ${title} to favorites` }).click();
  await chips.getByRole("button", { name: "Favorites" }).click();
  await expect(rows).toHaveCount(1);
  await rows.first().dispatchEvent("contextmenu");
  await expect(page.getByRole("dialog").getByRole("button", { name: "Duplicate" })).toBeVisible();
  await page.keyboard.press("Escape");
  await chips.getByRole("button", { name: "All" }).click();
  await expect(rows).toHaveCount(2);

  await main.getByRole("searchbox", { name: "Search forms" }).fill("Prayer");
  await expect(rows).toHaveCount(1);
  await main.getByRole("searchbox", { name: "Search forms" }).fill("");
  await expect(rows).toHaveCount(2);

  // A sort the person chose wins: Recent then only narrows, it never reorders.
  await main.locator("[data-phone-more]").click();
  await page.getByRole("dialog").getByRole("button", { name: "Name (A to Z)" }).click();
  if (await page.getByRole("dialog").count()) await page.keyboard.press("Escape");
  const titles = rows.getByRole("link").locator("[data-slot=item-title]"), byName = await titles.allInnerTexts();
  expect(byName).toEqual([...byName].sort((a, b) => a.localeCompare(b)));
  await chips.getByRole("button", { name: "Recent" }).click();
  await expect(titles).toHaveText(byName);
  await chips.getByRole("button", { name: "All" }).click();

  // Desktop has one row above the table: the state, then Recent and Favorites after a thin line; no second row of tabs.
  await page.setViewportSize({ width: 1440, height: 900 });
  const table = main.getByRole("table", { name: "Forms" }), row = main.getByRole("navigation", { name: "Show" }).locator("visible=true");
  await expect(main.getByRole("tab")).toHaveCount(0);
  await expect(row.getByRole("button")).toHaveText(["All", "Published", "Draft", "Recent", "Favorites"]);
  await expect(row.locator("[data-chip-divider]")).toHaveCount(1);
  await row.getByRole("button", { name: "Published", exact: true }).click();
  await expect(table).toHaveCount(0);
  await row.getByRole("button", { name: "Draft", exact: true }).click();
  await expect(table.getByRole("row")).toHaveCount(3);
  const found = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  expect(found.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
  await page.screenshot({ path: `${dir}/forms-1440-light.png` });
});
