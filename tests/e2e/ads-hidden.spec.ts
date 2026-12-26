import { expect, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// Ads are hidden until after launch (docs/decisions/2026-12-25-ads-after-launch.md): an owner sees no way into them, and a typed address goes to the Planner.
test.use({ actionTimeout: 30_000, navigationTimeout: 90_000, reducedMotion: "reduce" });

test("no visible link to ads is left for an owner, on a computer and on a phone", async ({ page }) => {
  test.setTimeout(420_000);
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const root = `/workspaces/${tenant}`;
  const links = page.locator(`a[href*="/social/ads"]`);
  for (const [width, height] of [[1280, 900], [390, 844]] as const) {
    await page.setViewportSize({ width, height });
    for (const path of ["home", "social/planner", "social/publish", "social/dashboard", "crm/reports", "campaigns"]) {
      await page.goto(`${root}/${path}`);
      await expect(page.getByRole("main")).toBeVisible();
      await expect(links, `${path} at ${width}`).toHaveCount(0);
      await expect(page.getByRole("link", { name: /^Ads$|New ad|Ad campaign|Boost/ }), `${path} at ${width}`).toHaveCount(0);
    }
    await page.goto(`${root}/home`);
    if (width === 390) await page.locator("[data-phone-create]").click();
    else await page.getByRole("button", { name: "Create", exact: true }).click();
    await expect(page.getByText(/Ad campaign|New ad/)).toHaveCount(0);
    await page.keyboard.press("Escape");
    for (const typed of ["social/ads", "social/ads/new", "social/ads/rules", "social/ads/leads"]) {
      await page.goto(`${root}/${typed}`);
      await expect(page).toHaveURL(`${root}/social/planner`);
    }
  }
});
