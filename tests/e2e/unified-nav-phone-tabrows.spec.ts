import { expect, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { unifiedNavOn } from "./helpers/unified-nav";
import { navEntries } from "../../src/lib/navigation";

// Founder rule (18 Dec 2026): no phone screen shows a second row of tabs under the section tabs; a page's own tabs belong in the section's title dropdown.
// This walks every registry page at 390 and reports the screens that still draw a tab list (or a pill/page navigation) inside the page. Synthetic data only.
test("no registry page shows a second tab row on the phone", async ({ page }) => {
  test.skip(!unifiedNavOn, "the earlier phone menu is on");
  test.setTimeout(900_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const found: string[] = [];
  for (const entry of navEntries) {
    if (entry.screen === "desktop" || !entry.path || entry.path.includes("[")) continue;
    await page.goto(`/workspaces/${tenant}${entry.path}`, { waitUntil: "domcontentloaded" }).catch(() => undefined);
    await page.waitForLoadState("networkidle", { timeout: 8_000 }).catch(() => undefined);
    const rows = await page.evaluate(() => [...document.querySelectorAll("main [role='tablist'], main nav[aria-label='Pages']")].filter((el) => (el as HTMLElement).offsetParent !== null)
      .map((el) => `${el.getAttribute("role") ?? "nav"}:${el.getAttribute("aria-label") ?? ""}:${(el.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 60)}`));
    if (rows.length > 0) found.push(`${entry.id} ${entry.path} -> ${rows.join(" | ")}`);
  }
  console.log("TABROWS\n" + found.join("\n"));
  // In-page segmented controls (a filter or a period inside one page), not page navigation: Discover listings, Newsletter analytics period, Fields object type.
  const segmented = ["discover ", "newsletterAnalytics ", "crmFields "];
  expect(found.filter((line) => !segmented.some((prefix) => line.startsWith(prefix))), "screens with a second tab row").toEqual([]);
});
