import { expect as base, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// Every personal and ministry phone screen names itself in the header (or, where the header has no title row, in the page's own header): never just the arrow.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, reducedMotion: "reduce", viewport: { width: 390, height: 844 } });
const headers = { origin };

/** The visible title text of the open screen: the header's title, else the page's visible heading. */
async function title(page: Page) {
  return page.evaluate(() => {
    const shown = (node: Element) => { const box = node.getBoundingClientRect(), css = getComputedStyle(node); return box.width > 1 && box.height > 1 && css.visibility !== "hidden" && !node.closest(".sr-only, [class*='max-lg:sr-only']"); };
    // A header with a title row must carry the title there.
    const row = document.querySelector("[data-phone-header-row]");
    const nodes = row && shown(row) ? [row.querySelector("[data-phone-destination]")] : [...document.querySelectorAll("[data-phone-title], [data-account-phone-header] p, [data-builder-title], h1")];
    return nodes.map((node) => (node && shown(node) ? node.textContent?.trim() ?? "" : "")).find(Boolean) ?? "";
  });
}
async function check(page: Page, routes: readonly string[]) {
  const nameless: string[] = [];
  for (const route of routes) {
    const response = await page.goto(route);
    if (response && response.status() === 404) continue; // a screen whose gate is closed here
    await expect(page.locator("main").first()).toBeVisible();
    try { await expect.poll(() => title(page), { timeout: 10_000 }).not.toBe(""); }
    catch { nameless.push(route); }
  }
  expect(nameless, "screens with no visible title").toEqual([]);
}

test("every personal phone screen has a visible title", async ({ page }) => {
  test.setTimeout(600_000);
  await signIn(page);
  await check(page, ["welcome", "activity", "bible", "bible/saved", "calendar", "churches", "communities", "connect", "downloads", "events", "help", "learning", "notes", "notifications", "prayer", "preferences", "profile", "purchases", "resources", "saved", "serving"].map((path) => `/account/${path}`).concat("/discover"));
});

test("every ministry phone screen has a visible title", async ({ page }) => {
  test.setTimeout(600_000);
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Synthetic Title Church", audience: "church" } })).json()).tenantId as string;
  expect(tenant).toBeTruthy();
  await check(page, ["home", "calendar", "events", "campaigns", "giving", "giving/ledger", "crm/people", "crm/companies", "crm/tasks", "crm/reports", "crm/forms", "crm/deals", "crm/settings", "social", "newsletter", "communities", "courses", "products", "docs", "files", "website", "link-in-bio", "blog", "mail", "connect", "volunteers", "church-profile", "appearance", "settings"].map((path) => `/workspaces/${tenant}/${path}`));
});
