import { expectToolScreen } from "./helpers/tool-rows";
import { mkdir } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect as base, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { smallTouchTargets } from "./helpers/touch-targets";
import { unifiedNavOn } from "./helpers/unified-nav";

// UI rework R4, Website / Blog articles (unified phone list pattern): title, search, chips (All, Published, Drafts, Scheduled), count,
// flat ItemGroup rows with the Website app tile, status badge, date, and trailing 44px menu, with New article and Blog settings behind •••.
// Synthetic articles only. Screenshots go to R4_SHOTS (default audit-shots/), never committed.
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

test("Website / Blog articles on phones: flat rows, search, chips, actions behind •••", async ({ page }) => {
  test.setTimeout(300_000);
  await mkdir(dir, { recursive: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", {
    headers: { origin },
    data: { name: "Grace Community Church", audience: "church" },
  })).json()).tenantId as string;

  // Open the blog once so settings are initialized, then seed two synthetic draft articles.
  await page.goto(`/workspaces/${tenant}/blog`);
  await expect(page.getByText("No articles yet")).toBeVisible();

  for (const title of ["Autumn Welcome Guide", "Sunday Teaching Notes"]) {
    const created = await page.request.post(`/api/workspaces/${tenant}/blog/posts`, { headers: { origin }, data: {} });
    expect(created.status()).toBe(200);
    const post = (await created.json()) as { id: string; version: number };
    const saved = await page.request.put(`/api/workspaces/${tenant}/blog/posts/${post.id}`, {
      headers: { origin },
      data: { version: post.version, title },
    });
    expect(saved.status()).toBe(200);
  }

  await page.goto(`/workspaces/${tenant}/blog`);
  const main = page.locator("main");
  const list = main.locator("[data-blog-phone-rows]");
  await expect(list).toBeVisible();
  const rows = list.locator("[data-article-row]");
  await expect(rows).toHaveCount(2);
  await expect(list).toContainText("Autumn Welcome Guide");
  await expect(list).toContainText("Sunday Teaching Notes");
  await expect(main.locator("[data-phone-count]")).toHaveText("2 articles");

  const chips = main.getByRole("navigation", { name: "Article status" });
  await expect(chips.getByRole("button")).toHaveText(["All", "Recent"]);

  await audit(page, "website-blog");
  await expectToolScreen(page, "Website");

  const filterBy = async (name: string) => { await main.locator("[data-phone-more]").click(); await page.getByRole("dialog").getByRole("button", { name: `Filter: ${name}` }).click(); };
  await filterBy("Published");
  await expect(main.getByText("No articles match.").filter({ visible: true })).toBeVisible();
  await chips.getByTestId("tool-filter").click();
  await filterBy("Drafts");
  await expect(rows).toHaveCount(2);
  await chips.getByTestId("tool-filter").click();
  // The row's other actions open from the keyboard button or a long press.
  await rows.first().locator("[data-row-options]").press("Enter");
  await expect(page.getByRole("dialog").getByRole("button", { name: "Delete" })).toBeVisible();
  await page.keyboard.press("Escape");

  await main.getByRole("searchbox", { name: "Search website…" }).fill("Autumn");
  await expect(rows).toHaveCount(1);
  await expect(list).toContainText("Autumn Welcome Guide");
  await main.getByRole("searchbox", { name: "Search website…" }).fill("");
  await expect(rows).toHaveCount(2);

  await main.locator("[data-phone-more]").click();
  const sheet = page.getByRole("dialog");
  await expect(sheet.getByRole("button", { name: "New article" })).toBeVisible();
  await expect(sheet.getByRole("button", { name: "Blog settings" })).toBeVisible();
  await page.keyboard.press("Escape");
});
