import { mkdir, writeFile } from "node:fs/promises";
import { expect as base, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { unifiedNavOn } from "./helpers/unified-nav";
import { resolveUnifiedNavigation } from "../../src/lib/unified-navigation";

// Founder rule (18 Dec 2026): one + per phone screen. A screen whose list header has its own add button keeps that one and the floating + goes; every other
// screen keeps the floating +. The Home Today's last block also clears the dock. Synthetic data and the local test database only.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, reducedMotion: "reduce" });
const dir = process.env.UNIFIED_NAV_SHOTS ?? "test-results/unified-nav";

test("phone: never two + buttons on one screen; the floating + stays where the screen has none; Home clears the dock at scroll end", async ({ page }) => {
  test.skip(!unifiedNavOn, "the earlier phone menu is on");
  test.setTimeout(900_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const nav = resolveUnifiedNavigation({ tenantId: tenant, role: "owner", audience: "church", pathname: `/workspaces/${tenant}/home`, screen: "phone", features: ["communities", "catalog", "events", "social", "office", "newsletter", "newsletterAutomations", "docs", "linkInBio", "blog", "discover", "giving", "fundraising", "churchReferrals"] });
  const pages = nav.destinations.flatMap((destination) => destination.sections.flatMap((section) => section.pages.map((p) => ({ where: `${destination.id}/${section.id}/${p.id}`, href: p.href }))));
  const both: string[] = [], keeps: string[] = [], hides: string[] = [];
  for (const { where, href } of pages) {
    await page.goto(href);
    await page.locator("main#main-content").waitFor({ timeout: 30_000 }).catch(() => undefined);
    await page.waitForLoadState("networkidle", { timeout: 10_000 }).catch(() => undefined);
    const state = await page.evaluate(() => {
      const shown = (selector: string) => [...document.querySelectorAll(selector)].some((element) => element.getClientRects().length > 0 && getComputedStyle(element).visibility !== "hidden");
      return { floating: shown("[data-phone-dock] [data-phone-create]"), own: shown("[data-phone-list-head] [data-list-add]") };
    });
    if (state.floating && state.own) both.push(`${where} (${href})`);
    (state.floating ? keeps : hides).push(where);
  }
  await mkdir(dir, { recursive: true });
  await writeFile(`${dir}/floating-plus.txt`, `Screens that keep the floating +:\n${keeps.join("\n")}\n\nScreens that hide it (their list header has its own add):\n${hides.join("\n")}\n`);
  expect(both, "screens with two + buttons").toEqual([]);
  expect(keeps, "the floating + stays on Home").toContain("home/today/homeOverview");
  expect(hides, "People has its own add").toContain("connect/people/people");

  // Home at scroll end: the last block clears the dock (the floating + row sits above the bottom bar).
  await page.goto(`/workspaces/${tenant}/home`);
  await page.locator("main#main-content").evaluate((main) => main.scrollTo(0, main.scrollHeight));
  await page.waitForTimeout(500);
  const gap = await page.evaluate(() => {
    const dock = document.querySelector("[data-phone-dock]")!.getBoundingClientRect();
    const last = [...document.querySelectorAll("[data-shell-content] > *")].filter((element) => element.getClientRects().length > 0).at(-1)!.getBoundingClientRect();
    return dock.top - last.bottom;
  });
  expect(gap, "space between the last Home block and the dock").toBeGreaterThanOrEqual(0);
});
