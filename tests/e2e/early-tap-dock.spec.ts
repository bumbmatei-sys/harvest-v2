import { expect, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// The bottom bar's app button, + Create and the list's ••• each keep a tap made before the page is ready.
test("a tap on the dock and on ••• made before the page is ready is played once", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Church", audience: "church" } })).json()).tenantId as string;
  let release = () => {}, gate = Promise.resolve();
  await page.route("**/_next/static/**/*.js*", async (route) => { await gate; await route.continue(); });
  const early = async (selector: string) => {
    gate = new Promise<void>((done) => { release = done; });
    await page.goto(`/workspaces/${tenant}/crm/people`, { waitUntil: "commit" });
    await page.locator(selector).filter({ visible: true }).first().click();
    release();
  };
  await early("[data-app-tools]");
  await expect(page.locator("[data-app-tools]")).toHaveAttribute("aria-expanded", "true");
  await early("[data-phone-create]");
  await expect(page.locator("[data-phone-sheet], [data-phone-create-menu], [role=dialog]").filter({ visible: true }).first()).toBeVisible();
  await early("[data-phone-more]");
  await expect(page.getByRole("dialog")).toBeVisible();
});
