import { expectToolScreen } from "./helpers/tool-rows";
import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect as base, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { phoneListOrderProblems } from "./helpers/phone-list-order";
import { smallTouchTargets } from "./helpers/touch-targets";
import { unifiedNavOn } from "./helpers/unified-nav";

// UI rework R4, Ministry Store / Products: flat unified phone rows (ItemGroup/Item with AppTile fallback, status badge, caption, chevron),
// search, All / Courses / Downloads chips, count, and New product behind •••. Synthetic catalog items only. Screenshots go to R4_SHOTS (default audit-shots/), never committed.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce" });
test.skip(!unifiedNavOn, "the navigation reference pattern ships with the unified menu");
const dir = process.env.R4_SHOTS ?? "audit-shots";

async function scheme(page: Page, mode: "light" | "dark") {
  await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
  await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, mode);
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

test("Store / Products on phones: flat unified rows, chips, search, New product behind •••", async ({ page }) => {
  test.setTimeout(300_000);
  await mkdir(dir, { recursive: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const api = `/api/workspaces/${tenant}`, stamp = randomUUID().slice(0, 8);
  const lesson = { title: "Welcome", published: true, body: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "You are here." }] }] } };
  const course = await (await page.request.post(`${api}/catalog`, { headers: { origin }, data: { kind: "course", slug: `romans-${stamp}`, title: "Romans study", summary: "Eight weeks together.", visibility: "listed", lessons: [lesson] } })).json() as { id: string; version: number };
  expect((await page.request.put(`${api}/catalog/${course.id}/state`, { headers: { origin }, data: { version: course.version, state: "published" } })).ok()).toBe(true);
  const download = await page.request.post(`${api}/catalog`, { headers: { origin }, data: { kind: "download", slug: `guide-${stamp}`, title: "Prayer guide", summary: "Weekly readings.", visibility: "unlisted" } });
  expect(download.ok()).toBe(true);

  await page.goto(`/workspaces/${tenant}/products`);
  const main = page.locator("main");
  const rows = main.locator("[data-catalog-phone-unified] [data-product-row]");
  await expect(rows).toHaveCount(2);
  await expect(main.locator("[data-phone-count]")).toHaveText("2 products");
  expect(await phoneListOrderProblems(page), "products header order").toEqual([]);
  await expect(main.locator(`[data-product-row="${course.id}"]`)).toContainText("Romans study");
  await expect(main.locator(`[data-product-row="${course.id}"]`)).toContainText("Free course");
  await audit(page, "store-products");
  await expectToolScreen(page, "Products");

  const chips = main.getByRole("navigation", { name: "Type" });
  await expect(chips.getByRole("button")).toHaveText(["All", "Recent"]);
  // The kind filter sits behind •••, shows as a chip while it is on, and that chip clears it.
  const filterBy = async (name: string) => { await main.locator("[data-phone-more]").click(); await page.getByRole("dialog").getByRole("button", { name: `Filter: ${name}` }).click(); };
  await filterBy("Courses");
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("Romans study");
  await chips.getByTestId("tool-filter").click();
  await filterBy("Downloads");
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("Prayer guide");
  await expect(rows.first()).toContainText("Draft · Free resource · Unlisted");
  await chips.getByTestId("tool-filter").click();
  await chips.getByRole("button", { name: "Recent" }).click();
  await expect(rows).toHaveCount(2);
  await chips.getByRole("button", { name: "All" }).click();

  const search = main.getByRole("searchbox", { name: "Search products…" });
  await search.fill("nonexistent");
  await expect(rows).toHaveCount(0);
  await expect(main.getByText("No matches")).toBeVisible();
  await search.fill("");
  await expect(rows).toHaveCount(2);

  await main.locator("[data-phone-more]").click();
  await expect(page.getByRole("dialog").getByRole("button", { name: "New product" })).toBeVisible();
  await page.keyboard.press("Escape");
});
