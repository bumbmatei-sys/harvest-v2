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
    // Volunteers is drawn (24 Dec 2026) as a full screen with a back header, which replaces the section tabs, and one joined switch of its own.
    if (entry.path.split("?")[0] === "/volunteers") continue;
    await page.goto(`/workspaces/${tenant}${entry.path}`, { waitUntil: "domcontentloaded" }).catch(() => undefined);
    await page.waitForLoadState("networkidle", { timeout: 8_000 }).catch(() => undefined);
    const rows = await page.evaluate(() => [...document.querySelectorAll("main [role='tablist'], main nav[aria-label='Pages'], main [data-volunteers-tabs]")].filter((el) => (el as HTMLElement).offsetParent !== null)
      .map((el) => `${el.getAttribute("role") ?? "nav"}:${el.getAttribute("aria-label") ?? ""}:${(el.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 60)}`));
    // Bookings is drawn (26 Dec 2026) the same way as Volunteers, a full screen with a back header: that one switch is allowed, nothing beside it.
    if (entry.path === "/bookings" && rows.length === 1 && rows[0].startsWith("tablist:Bookings views:")) {
      await expect(page.locator("[data-bookings][data-phone-fullscreen]")).toBeVisible();
      await expect(page.locator("[data-phone-sections]:visible")).toHaveCount(0);
      continue;
    }
    if (rows.length > 0) found.push(`${entry.id} ${entry.path} -> ${rows.join(" | ")}`);
  }
  console.log("TABROWS\n" + found.join("\n"));
  expect(found, "screens with a second tab row").toEqual([]);
});

// A detail page is full screen with its back header, which REPLACES the section tabs; it may carry one tab row of its own, never both (founder, 18 Dec 2026).
test("a detail page never shows the section tabs together with its own tab row", async ({ page }) => {
  test.skip(!unifiedNavOn, "the earlier phone menu is on");
  test.setTimeout(600_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const api = `/api/workspaces/${tenant}`, root = `/workspaces/${tenant}`;
  const json = async (url: string, data: object) => (await (await page.request.post(url, { headers: { origin, "Idempotency-Key": crypto.randomUUID() }, data })).json()) as { id?: string; tenantId?: string };
  const contact = await json(`${api}/contacts`, { name: "Anna Wilson", email: "anna.wilson@example.invalid" });
  const company = await json(`${api}/companies`, { name: "Hope Church", domain: "hope.example.invalid" });
  const campaign = await json(`${api}/campaigns`, { name: "Autumn outreach", type: "conference" });
  const slug = `grace-${crypto.randomUUID().slice(0, 6)}`;
  await json(`${api}/communities`, { name: "Grace Circle", slug });
  const pages: [string, string | undefined][] = [["contact", contact.id && `${root}/crm/people/${contact.id}`], ["company", company.id && `${root}/crm/companies/${company.id}`], ["campaign", campaign.id && `${root}/campaigns/${campaign.id}`], ["community", `/communities/${slug}`], ["volunteers", `${root}/volunteers`]];
  const both: string[] = [];
  for (const [name, href] of pages) {
    if (!href) continue;
    await page.goto(href, { waitUntil: "domcontentloaded" });
    await page.waitForLoadState("networkidle", { timeout: 8_000 }).catch(() => undefined);
    const state = await page.evaluate(() => {
      const visible = (el: Element | null) => !!el && (el as HTMLElement).offsetParent !== null;
      const sections = visible(document.querySelector("[data-phone-sections]"));
      const tabRows = [...document.querySelectorAll("[role='tablist'], nav[aria-label='Pages'], [data-volunteers-tabs]")].filter(visible).length;
      return { sections, tabRows };
    });
    console.log(`DETAIL ${name} sectionTabs=${state.sections} ownTabRows=${state.tabRows}`);
    if (state.sections && state.tabRows > 0) both.push(name);
  }
  expect(both, "detail pages with section tabs and their own tab row").toEqual([]);
});
