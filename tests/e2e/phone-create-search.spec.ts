import { mkdir } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect as base, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

// The universal Create sheet and the global search of the founder's navigation reference (R1 C, 20 Dec 2026), at 390: the dock + opens a full-height sheet with search and a "Suggested" tag; the header's search pill opens a full-height search over the open app's pages and the records this person can read.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, reducedMotion: "reduce" });
const dir = `${process.env.UNIFIED_NAV_SHOTS ?? "test-results/unified-nav"}/r1`;
const headers = { origin };
async function scheme(page: Page, mode: "light" | "dark") {
  await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
  await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, mode);
}
async function checks(page: Page, name: string) {
  for (const mode of ["light", "dark"] as const) {
    await scheme(page, mode); await settleForAxe(page);
    // The resting state: the pointer that tapped the sheet open is moved away, so no row shows a hover.
    await page.mouse.move(0, 0);
    const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    expect.soft(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), `${name} ${mode} axe`).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${name} ${mode} sideways scroll`).toBe(true);
    await page.screenshot({ path: `${dir}/${name}-${mode}.png` });
  }
  await scheme(page, "light");
}
/** The page behind a sheet is dimmed like the reference: #000 at 60% with a 3px blur, the same overlay for every phone sheet. */
async function dimmed(page: Page, selector = "[data-slot='sheet-overlay']") {
  const style = await page.locator(selector).last().evaluate((node) => { const css = getComputedStyle(node); return { background: css.backgroundColor, filter: css.backdropFilter }; });
  expect(style.background, "overlay background").toBe("rgba(0, 0, 0, 0.6)");
  expect(style.filter, "overlay backdrop-filter").toBe("blur(3px)");
}
const small = (page: Page, scope: string) => page.locator(`${scope} :is(a, button)`).evaluateAll((nodes) => nodes.filter((n) => { const b = n.getBoundingClientRect(); return b.width > 0 && (b.height < 43.5 || b.width < 43.5) && getComputedStyle(n).visibility !== "hidden"; }).map((n) => (n.getAttribute("aria-label") ?? n.textContent ?? "").slice(0, 30)));


test("phone create sheet and global search", async ({ page }) => {
  test.setTimeout(420_000);
  await mkdir(dir, { recursive: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  expect((await page.request.put("/api/account/profile", { headers, data: { name: "Paul Grant", locale: null, cityRegion: null } })).ok()).toBe(true);
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const person = await page.request.post(`/api/workspaces/${tenant}/contacts`, { headers, data: { name: "Marta Synthetic" } });
  expect(person.ok()).toBe(true);
  await page.goto(`/workspaces/${tenant}/home`);
  await expect(page.locator("[data-hydrated=true]")).toBeVisible();

  // Create: one + (the dock's), a full-height sheet with search; every row is an existing create flow.
  await expect(page.locator("[data-phone-create]")).toHaveCount(1);
  await page.locator("[data-phone-create]").click();
  const create = page.locator("[data-slot='phone-sheet']");
  await expect(create.getByRole("heading", { name: "Create" })).toBeVisible();
  await dimmed(page);
  const height = (await create.boundingBox())!.height;
  expect(Math.round(height)).toBe(Math.round(844 * 0.8)); // founder, 22 Dec: bottom sheets open at 80%
  const rows = create.locator("[data-create-kind]");
  expect(await rows.count()).toBeGreaterThan(3);
  expect(await rows.evaluateAll((nodes) => nodes.every((node) => (node as HTMLAnchorElement).getAttribute("href")?.startsWith("/workspaces/")))).toBe(true);
  // Each row: a coloured 37px app tile, the action's name and a one-line description.
  const personRow = create.locator("[data-create-kind='person']");
  await expect(personRow).toContainText("Save someone you've just met");
  const tile = (await personRow.locator("span[aria-hidden='true']").first().boundingBox())!;
  expect([Math.round(tile.width), Math.round(tile.height)]).toEqual([37, 37]);
  expect(await small(page, "[data-slot='phone-sheet']")).toEqual([]);
  await checks(page, "create-sheet");
  // No row is highlighted until there is hover or keyboard focus; the first key press shows the focused row.
  const background = (locator: ReturnType<typeof page.locator>) => locator.evaluate((node) => getComputedStyle(node).backgroundColor);
  await page.mouse.move(5, 5);
  expect(await background(create.locator("[data-create-kind]").first())).toBe("rgba(0, 0, 0, 0)");
  await create.getByRole("combobox").press("ArrowDown");
  expect(await background(create.locator("[data-create-kind]").nth(1))).not.toBe("rgba(0, 0, 0, 0)");
  await create.getByRole("combobox").fill("task");
  await expect(rows.first()).toContainText(/task/i);
  await page.keyboard.press("Escape");
  await expect(create).toHaveCount(0);

  // On People the people kinds are suggested first.
  await page.goto(`/workspaces/${tenant}/crm/people`);
  await expect(page.locator("[data-hydrated=true]")).toBeVisible();
  await page.locator("[data-phone-create]").click();
  await expect(page.locator("[data-slot='phone-sheet'] [data-suggested]").first()).toBeVisible();
  await page.keyboard.press("Escape");

  // Search: the pill opens a full-height sheet; apps match by name, records come from the read-only fan-out.
  await page.goto(`/workspaces/${tenant}/home`);
  await expect(page.locator("[data-hydrated=true]")).toBeVisible();
  await page.locator("[data-phone-search-row] [data-phone-search]").click();
  const search = page.locator("[data-phone-search-menu]");
  await expect(search.getByRole("heading", { name: "Search" })).toBeVisible();
  await dimmed(page);
  await expect(search.locator("[data-search-group='apps']")).toBeVisible();
  // Suggested are the compact model's apps (not raw pages), each with "Application" and a coloured tile.
  await expect(search.locator("[data-search-group='apps']")).toContainText("Application");
  await expect(search.locator("[data-search-group='apps']").getByText("People", { exact: true }).first()).toBeVisible();
  await expect(search.locator("[data-search-group='apps']").getByText("Dashboard", { exact: true })).toHaveCount(0);
  await expect(search.getByRole("combobox")).toHaveAttribute("placeholder", "Search Harvest…");
  await checks(page, "search");
  await search.getByRole("combobox").fill("Marta");
  await expect(search.locator("[data-search-kind='person']")).toContainText("Marta Synthetic");
  await expect(search.locator("[data-search-kind='person']")).toHaveAttribute("href", /\/crm\/people\//);
  expect(await small(page, "[data-phone-search-menu]")).toEqual([]);
  await search.getByRole("combobox").fill("zzzz-nothing");
  await expect(search.getByText("No pages match")).toBeVisible();
  await search.getByRole("combobox").fill("Marta");
  await search.locator("[data-search-kind='person']").click();
  await expect(page).toHaveURL(/\/crm\/people\//);

  // The route returns the same records over HTTP (a non-member is refused by the role matrix case).
  const hits = await (await page.request.get(`/api/workspaces/${tenant}/search?q=Marta`)).json();
  expect(hits.hits.map((hit: { kind: string }) => hit.kind)).toContain("person");
  expect((await page.request.get(`/api/workspaces/${tenant}/search?q=a`)).status()).toBe(200);
});
