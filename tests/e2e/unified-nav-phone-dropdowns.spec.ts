import { mkdir } from "node:fs/promises";
import { expect as base, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { unifiedNavOn } from "./helpers/unified-nav";

// Every phone section tab that has other pages is the same "Title ▾" dropdown (founder decision, 18 Dec 2026): one screenshot of each, light and dark, for review.
// Synthetic data and the local test database only. Screenshots go to UNIFIED_NAV_SHOTS (default test-results/unified-nav), never committed.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, reducedMotion: "reduce" });
const dir = `${process.env.UNIFIED_NAV_SHOTS ?? "test-results/unified-nav"}/dropdowns`;

async function scheme(page: Page, mode: "light" | "dark") {
  await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
  await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, mode);
}

test("each phone section tab with other pages opens the shared title dropdown, light and dark", async ({ page }) => {
  test.skip(!unifiedNavOn, "the earlier phone menu is on");
  test.setTimeout(900_000);
  await mkdir(dir, { recursive: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const root = `/workspaces/${tenant}`;
  const dock = page.getByRole("navigation", { name: "Main menu" });
  const seen: string[] = [], skipped: string[] = [];
  for (const destination of ["Connect", "Publish", "Manage"]) {
    await page.goto(`${root}/home`);
    await dock.getByRole("link", { name: destination }).click();
    await expect(page).not.toHaveURL(/\/home(\?|$)/);
    await expect(page.locator("main#main-content")).toBeVisible();
    const tabs = page.getByRole("navigation", { name: "Sections" }).getByRole("link");
    const count = await tabs.count();
    for (let index = 0; index < count; index++) {
      const tab = page.getByRole("navigation", { name: "Sections" }).getByRole("link").nth(index);
      await tab.click();
      await expect(tab).toHaveAttribute("aria-current", "page");
      await expect(page.locator("main#main-content")).toBeVisible();
      await page.waitForLoadState("networkidle", { timeout: 10_000 }).catch(() => undefined);
      await page.waitForTimeout(500);
      await expect(page.locator("main [data-slot='skeleton']")).toHaveCount(0, { timeout: 20_000 }); // capture after the content has loaded
      if ((await tab.getAttribute("data-section-page-menu")) === null) { skipped.push(`${destination}-${index + 1}-${(await tab.innerText()).trim()}`); continue; } // a tab with one page has no ▾
      if (!(await page.getByRole("menu").isVisible())) await tab.click(); // tapping the open section opens its dropdown
      await expect(page.getByRole("menu")).toBeVisible();
      const label = (await tab.innerText()).trim();
      // Every phone menu is the shared bottom sheet (founder, 19 Dec 2026): full width, on the bottom edge, with the handle, a title row (the section's name) and a close button.
      const menuBox = (await page.locator("[data-sheet-menu]").boundingBox())!, viewport = page.viewportSize()!;
      expect(menuBox.x, `${destination} ${label} sheet left`).toBeLessThanOrEqual(1);
      expect(menuBox.width, `${destination} ${label} sheet width`).toBeGreaterThanOrEqual(viewport.width - 1);
      expect(Math.abs(menuBox.y + menuBox.height - viewport.height), `${destination} ${label} sheet on the bottom edge`).toBeLessThanOrEqual(1);
      await expect(page.locator("[data-sheet-menu] [data-sheet-title]")).toBeVisible();
      await expect(page.locator("[data-sheet-menu]").getByRole("button", { name: "Back" })).toBeVisible(); // the sheet's labelled close button, focusable and not hidden from assistive tech
      const name = `${destination}-${index + 1}-${label}`.toLowerCase().replace(/[^a-z0-9]+/g, "-");
      seen.push(name);
      for (const mode of ["light", "dark"] as const) { await scheme(page, mode); await page.waitForTimeout(200); await page.screenshot({ path: `${dir}/${name}-${mode}.png` }); }
      await scheme(page, "light");
      await page.keyboard.press("Escape");
    }
  }
  console.log(`DROPDOWNS seen=${seen.join(",")} single-page=${skipped.join(",")}`);
  expect(seen.length).toBeGreaterThan(2);
});

test("a tap on the sheet's shade closes it and does not reach the page underneath", async ({ page }) => {
  test.skip(!unifiedNavOn, "the earlier phone menu is on");
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  await page.goto(`/workspaces/${tenant}/crm/people`);
  await expect(page.locator("[data-hydrated=true]")).toBeVisible();
  const projects = page.getByRole("navigation", { name: "Sections" }).getByRole("link", { name: "Projects" });
  for (const open of [
    async () => { await page.getByRole("navigation", { name: "Sections" }).getByRole("link", { name: "People" }).click(); },
    async () => { await page.locator("[data-phone-account]").getByRole("button", { name: "Account menu" }).click(); },
  ]) {
    await open();
    await expect(page.locator("[data-sheet-menu]")).toBeVisible();
    const box = (await projects.boundingBox())!;
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2); // the tap lands on the shade, over the Projects tab
    await expect(page.locator("[data-sheet-menu]")).toHaveCount(0);
    await page.waitForTimeout(500);
    await expect(page).toHaveURL(new RegExp(`/workspaces/${tenant}/crm/people$`));
  }
});
