import { expect as base, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { unifiedNavOn } from "./helpers/unified-nav";
import { resolveUnifiedNavigation } from "../../src/lib/unified-navigation";

// Founder rule (18 Dec 2026): on a phone every screen has exactly two navigation rows (the bottom bar and the top section pills). Inside a screen only filters, search
// and record-level tabs are allowed: no row that navigates to other pages of the same section. This walks every page of every section at 390px and fails on one.
// Synthetic data and the local test database only.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, reducedMotion: "reduce" });

test("phone: no screen draws a row of page links beyond the bottom bar and the top section pills", async ({ page }) => {
  test.skip(!unifiedNavOn, "the earlier phone menu is on");
  test.setTimeout(900_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const nav = resolveUnifiedNavigation({ tenantId: tenant, role: "owner", audience: "church", pathname: `/workspaces/${tenant}/home`, screen: "phone", features: ["communities", "catalog", "events", "social", "office", "newsletter", "newsletterAutomations", "docs", "linkInBio", "blog", "discover", "giving", "fundraising", "churchReferrals"] });
  const pages = nav.destinations.flatMap((destination) => destination.sections.flatMap((section) => section.pages.map((p) => ({ where: `${destination.id}/${section.id}/${p.id}`, href: p.href }))));
  const registry = pages.map((p) => p.href);
  expect(pages.length).toBeGreaterThan(20);
  const offenders: string[] = [];
  for (const { where, href } of pages) {
    await page.goto(href);
    await page.locator("main#main-content, [data-hydrated=true]").first().waitFor({ timeout: 30_000 }).catch(() => undefined);
    await page.waitForLoadState("networkidle", { timeout: 10_000 }).catch(() => undefined);
    const rows = await page.evaluate((hrefs) => {
      const known = new Set(hrefs);
      const skip = "[data-phone-dock], [data-shell-header], [role=menu], [data-sidebar], [data-slot=sidebar], nav[aria-label=Sections], nav[aria-label='Main menu']";
      // A row = two or more different section pages linked from controls of pill or tab height on the same line (cards and "See all" links in blocks are content).
      const found: { path: string; top: number }[] = [];
      for (const a of Array.from(document.querySelectorAll<HTMLAnchorElement>("a[href]"))) {
        const path = new URL(a.href, location.origin).pathname;
        if (!known.has(path) || a.closest(skip)) continue;
        const rect = a.getBoundingClientRect();
        if (!rect.width || !rect.height || rect.height > 48) continue;
        found.push({ path, top: Math.round(rect.top + window.scrollY) });
      }
      const lines = new Map<number, Set<string>>();
      for (const { path, top } of found) { const key = Math.round(top / 8); (lines.get(key) ?? lines.set(key, new Set()).get(key)!).add(path); }
      return [...lines.values()].filter((paths) => paths.size >= 2).map((paths) => [...paths].join(", "));
    }, registry);
    for (const row of rows) offenders.push(`${where} (${href}): ${row}`);
  }
  expect(offenders, "screens with a row of links to other section pages").toEqual([]);
});
