import { expect as base, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { accessAreas, accessLevels } from "../../src/lib/access-areas";
import { resolveCompactPhone } from "../../src/lib/compact-phone-navigation";
import { resolveUnifiedNavigation, resolveUnifiedPhoneNavigation } from "../../src/lib/unified-navigation";
import type { NavFeature } from "../../src/lib/navigation";
import { readFileSync } from "node:fs";
const en = JSON.parse(readFileSync("messages/en.json", "utf8")) as { ComponentsAccessState: { workspaceAccessDenied: string } };

// Every link either menu draws for a collaborator must open: for each area at each level, on the phone and on the computer. Synthetic data only.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, reducedMotion: "reduce" });
const features: NavFeature[] = ["communities", "catalog", "events", "social", "office", "newsletter", "newsletterAutomations", "docs", "linkInBio", "blog", "discover", "giving", "fundraising", "churchReferrals"];

function links(tenantId: string, role: string) {
  const viewer = { tenantId, role, audience: "church" as const, features, pathname: `/workspaces/${tenantId}/home` };
  const desktop = resolveUnifiedNavigation({ ...viewer, screen: "desktop" });
  const model = resolveCompactPhone({ mode: "ministry", nav: resolveUnifiedPhoneNavigation(viewer) });
  return [...new Set([...desktop.destinations.flatMap((d) => d.sections.flatMap((section) => section.pages.map((page) => page.href))),
    ...[...model.fixed, ...model.tools].flatMap((group) => group.pages.map((page) => page.href))])];
}
/** Why a page did not open, or null. A page that renders but whose own data is refused did not open either. */
async function refused(page: Page, tenantId: string, href: string) {
  const denied: string[] = [];
  // The shell's CRM bell asks on every page and is refused for most collaborators whatever page is open: not the link's fault.
  const watch = (response: { status(): number; url(): string }) => {
    if ([401, 403].includes(response.status()) && response.url().includes(`/api/workspaces/${tenantId}/`) && !response.url().endsWith("/crm/notifications")) denied.push(`${response.status()} ${new URL(response.url()).pathname.split(tenantId)[1]}`);
  };
  page.on("response", watch);
  const response = await page.goto(href);
  await page.waitForLoadState("networkidle", { timeout: 8_000 }).catch(() => undefined);
  page.off("response", watch);
  if ((response?.status() ?? 0) >= 400) return `status ${response!.status()}`;
  if (await page.getByRole("heading", { name: en.ComponentsAccessState.workspaceAccessDenied, exact: true }).count()) return "no access";
  return denied.length ? denied.join(", ") : null;
}

test("every menu link a collaborator is given opens", async ({ page, browser }) => {
  test.setTimeout(1_500_000);
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const context = await browser.newContext({ baseURL: origin, viewport: { width: 1280, height: 900 }, reducedMotion: "reduce" }), member = await context.newPage();
  const email = await signIn(member, `links-${Date.now()}@example.invalid`);
  const put = (role: string, grants: Record<string, string>) => page.request.put(`/api/workspaces/${tenant}/members`, { headers: { origin }, data: { email, role, grants } });
  expect((await put("member", {})).ok()).toBe(true);
  // A link the owner cannot open either is a module that is off here, not a fault of the collaborator's menu.
  const off = new Set<string>();
  for (const href of links(tenant, "owner")) if (await refused(page, tenant, href)) off.add(href);
  const dead: string[] = [];
  for (const area of accessAreas) for (const level of accessLevels) {
    expect((await put("collaborator", { [area]: level })).status()).toBe(200);
    for (const href of links(tenant, `collaborator;${area}=${level}`).filter((item) => !off.has(item))) {
      const why = await refused(member, tenant, href);
      if (why) dead.push(`${area}=${level} ${href.split(tenant)[1]}: ${why}`);
    }
  }
  expect(dead).toEqual([]);
  await context.close();
});
