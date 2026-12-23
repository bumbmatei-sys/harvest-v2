import { navEntries, type NavFeature } from "../../src/lib/navigation";
import { resolveUnifiedNavigation } from "../../src/lib/unified-navigation";
import { expect as check, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// U03-12: every page the new menu offers an owner opens, on a desktop and on a phone. Which menu offers what is checked in
// tests/unit/u03-reachability.test.ts and listed in docs/acceptance/u03.md.
const expect = check.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 180_000, reducedMotion: "reduce" });
// `churchRequests` follows the church directory listing switch, which the test server leaves closed: the real menu does not offer Requests there either.
const features = [...new Set(navEntries.flatMap((entry) => entry.feature ?? []))].filter((feature) => !feature.endsWith("Off") && feature !== "churchRequests") as NavFeature[];

for (const [screen, width, height] of [["desktop", 1440, 900], ["phone", 390, 844]] as const) {
  test(`every ${screen} menu page opens for an owner`, async ({ page }) => {
    test.setTimeout(1_200_000);
    await page.setViewportSize({ width, height });
    await signIn(page);
    const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
    const menu = resolveUnifiedNavigation({ tenantId: tenant, role: "owner", audience: "church", pathname: `/workspaces/${tenant}/home`, features, screen });
    const hrefs = [...menu.destinations.flatMap((destination) => destination.sections.flatMap((section) => section.pages.map((entry) => entry.href))), ...(menu.discover ? [menu.discover.href] : [])];
    expect(hrefs.length).toBeGreaterThan(30);
    const broken: string[] = [];
    for (const href of hrefs) {
      const answer = await page.goto(href, { waitUntil: "domcontentloaded" });
      const heading = page.locator("h1").first();
      const titled = await heading.waitFor({ state: "attached", timeout: 60_000 }).then(() => true, () => false);
      // Not the not-found page and not the no-access screen: both have a heading of their own.
      const words = titled ? await heading.innerText().catch(() => "") : "";
      const missing = titled ? /404|could not be found|not found|access denied/i.test(words) : true;
      if ((answer?.status() ?? 500) >= 400 || missing) broken.push(`${href.replace(`/workspaces/${tenant}`, "")} ${answer?.status()} ${titled ? words : "no heading"}`);
    }
    expect(broken).toEqual([]);
  });
}
