import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { expect as base, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// Phase 8 speed (14 Dec): a slow section answers a tap at once with its loading outline (src/components/section-loading.tsx) instead of keeping the
// old page on screen until the server has answered. Home's page request is held back here, so the outline must show before it, then give way to
// Home. Screens for the founder go to audit-shots/section-loading (CI uploads them): desktop and phone, light and dark. Never committed.
const expect = base.configure({ timeout: 30_000 });

async function openHomeWhileHeld(page: Page, root: string, shot: string) {
  const held: (() => void)[] = [];
  const home = (url: URL) => url.pathname === `${root}/home`;
  await page.route(home, async (route) => {
    const headers = route.request().headers();
    // Only the section change itself waits; a prefetch (which carries the outline) goes through.
    if (headers.rsc === "1" && !headers["next-router-prefetch"]) await new Promise<void>((resolve) => { held.push(resolve); });
    await route.continue();
  });
  await page.locator(`a[href="${root}/home"]:visible`).first().click();
  const outline = page.getByRole("status", { name: "Loading section" }).filter({ visible: true });
  await expect(outline).toBeVisible();
  await page.screenshot({ path: shot });
  for (const resolve of held.splice(0)) resolve();
  await expect(page).toHaveURL((url) => url.pathname === `${root}/home`);
  await expect(outline).toHaveCount(0);
  await page.unroute(home);
}

test("a slow section shows its loading outline at once, then the section: desktop and phone, light and dark", async ({ page }) => {
  test.setTimeout(240_000);
  const dir = process.env.SECTION_LOADING_SHOTS ?? "audit-shots/section-loading";
  await mkdir(dir, { recursive: true });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const root = `/workspaces/${tenant}`;
  for (const [device, viewport] of [["desktop", { width: 1440, height: 900 }], ["phone", { width: 390, height: 844 }]] as const) {
    await page.setViewportSize(viewport);
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      // The link's prefetch brings the outline; with the page request held, the router can show only what it already has.
      const prefetched = page.waitForResponse((response) => response.url().includes(`${root}/home`) && !!response.request().headers()["next-router-prefetch"]);
      await page.goto(`${root}/church-profile`);
      await expect(page.locator(`a[href="${root}/home"]:visible`).first()).toBeVisible();
      await prefetched;
      await page.waitForTimeout(500);
      await openHomeWhileHeld(page, root, join(dir, `${device}-${scheme}-loading.png`));
      await page.screenshot({ path: join(dir, `${device}-${scheme}-home.png`) });
    }
  }
  expect(errors).toEqual([]);
});
