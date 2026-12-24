import { mkdir } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect as base, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { smallTouchTargets } from "./helpers/touch-targets";
import { unifiedNavOn } from "./helpers/unified-nav";

// UI rework R4, Ministry Reports (unified phone): title · search · period chips · flat data-phone-rows lists (Summary + expandable Breakdowns) · CSV exports behind •••.
// Synthetic data only. Screenshots go to R4_SHOTS (default audit-shots/), never committed.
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

async function audit(page: Page, name: string, scope = "[data-shell-content]") {
  for (const mode of ["light", "dark"] as const) {
    await scheme(page, mode);
    expect.soft(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${name} ${mode} sideways scroll`).toBe(true);
    expect.soft(await smallTouchTargets(page, { scope, heightOnly: true }), `${name} ${mode} targets under 44px`).toEqual([]);
    const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    expect.soft(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), `${name} ${mode} axe`).toEqual([]);
    await page.screenshot({ path: `${dir}/${name}-390-${mode}.png` });
  }
  await scheme(page, "light");
}

test("Reports on unified phone: list of reports, the overview with summary and breakdown rows, period chips, CSV exports in More", async ({ page }) => {
  test.setTimeout(300_000);
  await mkdir(dir, { recursive: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);

  const tenant = (await (await page.request.post("/api/workspaces", {
    headers: { origin },
    data: { name: "Grace Community Church", audience: "church" },
  })).json()).tenantId as string;
  const apiRoot = `/api/workspaces/${tenant}`;

  // Seed synthetic records so both summary metrics and breakdown rows render.
  const company = (await (await page.request.post(`${apiRoot}/companies`, { headers: { origin }, data: { name: "Synthetic Hope Chapel" } })).json()).id as string;
  expect((await page.request.get(`${apiRoot}/crm/pipelines`)).status()).toBe(200);
  for (let n = 0; n < 6; n++) {
    expect((await page.request.post(`${apiRoot}/crm/deals`, { headers: { origin }, data: { name: `Synthetic deal ${n}`, companyId: company } })).status()).toBe(201);
  }
  const later = new Date(Date.now() + 14 * 86_400_000).toISOString();
  for (let n = 0; n < 6; n++) {
    expect((await page.request.post(`${apiRoot}/crm/tasks`, { headers: { origin }, data: { title: `Synthetic task ${n}`, dueAt: later } })).status()).toBe(201);
  }
  for (let n = 0; n < 6; n++) {
    expect((await page.request.post(`${apiRoot}/contacts`, { headers: { origin }, data: { name: `Synthetic person ${n}`, email: `r4reports${n}@example.test` } })).status()).toBe(201);
  }

  await page.goto(`/workspaces/${tenant}/crm/reports`);
  const main = page.locator("main");
  // First level: the list of reports, searchable; each row opens its report.
  const list = main.locator("[data-reports-list] [data-report-row]");
  await expect(list).toHaveText([/Ministry overview.*People and activity/, /Giving report.*Income and expenses/, /Project progress.*Active projects/]);
  await audit(page, "reports-list");
  const search = main.getByRole("searchbox", { name: "Search reports", exact: true });
  await search.fill("giving");
  await expect(list).toHaveCount(1);
  await search.fill("zzzz-no-match");
  await expect(main.getByText("No matching reports")).toBeVisible();
  await search.fill("");
  await expect(main.locator('[data-report-row="giving"] a')).toHaveAttribute("href", `/workspaces/${tenant}/giving/ledger?view=all`);
  await expect(main.locator('[data-report-row="projects"] a')).toHaveAttribute("href", `/workspaces/${tenant}/campaigns`);

  await main.locator('[data-report-row="overview"] button').click();
  const root = page.locator("[data-reports-unified]");
  await expect(root).toBeVisible();
  await expect(root).toHaveAttribute("data-ready", "true");
  await expect(root).toHaveAttribute("data-period", "last30");
  await expect(root.getByTestId("report-scope-phone")).toHaveCount(0);

  // Summary and Breakdowns lists use data-phone-rows with direct <li> children.
  await expect(root.locator('[data-testid="report-stats"][data-phone-rows] > li')).toHaveCount(6);
  await expect(root.locator('[data-testid="reports-phone-breakdowns"][data-phone-rows] > li[data-report-breakdown]')).toHaveCount(4);

  // Period chips switch reporting period.
  const chips = root.getByRole("navigation", { name: "Reporting period" });
  await expect(chips.getByRole("button")).toHaveText(["7 days", "30 days", "90 days", "This month", "Last month"]);
  await audit(page, "reports-unified", "[data-report-detail]");

  await chips.getByRole("button", { name: "Last month" }).click();
  await expect(root).toHaveAttribute("data-period", "lastMonth");
  await expect(root).toHaveAttribute("data-ready", "true");
  // Open tasks are current (not period-scoped), so quiet stays false while seeded open tasks remain; period-scoped counts read 0.
  await expect(root.locator('[data-metric="deals"]').getByTestId("report-value")).toHaveText("0");
  await expect(root.locator('[data-metric="conversion"]').getByTestId("report-value")).toHaveText("–");
  await expect(root.locator('[data-metric="completed"]').getByTestId("report-value")).toHaveText("0");
  await expect(root.locator('[data-metric="overdue"]').getByTestId("report-value")).toHaveText("0");

  await chips.getByRole("button", { name: "30 days" }).click();
  await expect(root).toHaveAttribute("data-period", "last30");
  await expect(root).toHaveAttribute("data-ready", "true");

  await expect(root.locator("[data-report-breakdown]")).toHaveCount(4);

  // Expanding a breakdown shows the existing report table card inline.
  await root.getByRole("button", { name: "Show details for Journey cards by outcome" }).click();
  await expect(root.getByTestId("report-card-deals")).toBeVisible();
  await audit(page, "reports-unified-expanded", "[data-report-detail]");
  await root.getByRole("button", { name: "Hide details for Journey cards by outcome" }).click();
  await expect(root.getByTestId("report-card-deals")).toHaveCount(0);

  // Owner CSV exports sit in the detail's More menu.
  await page.locator("[data-report-detail]").getByRole("button", { name: "More actions" }).click();
  const menu = page.getByRole("menu");
  for (const table of ["deals", "tasks", "sources", "stages"]) await expect(menu.getByTestId(`phone-report-export-${table}`)).toBeVisible();
  await page.keyboard.press("Escape");

  // The open report is in the address: a reload keeps it and the browser's Back closes it.
  await expect(page).toHaveURL(/report=overview/);
  await page.reload();
  await expect(root).toBeVisible();
  await page.getByTestId("phone-detail-back").click();
  await expect(page).not.toHaveURL(/report=overview/);
  await main.locator('[data-report-row="overview"] button').click();
  await page.goBack();
  await expect(root).toHaveCount(0);
  await expect(list).toHaveCount(3);
  await main.locator('[data-report-row="overview"] button').click();

  // Back returns to the list.
  await page.getByTestId("phone-detail-back").click();
  await expect(list).toHaveCount(3);
});
