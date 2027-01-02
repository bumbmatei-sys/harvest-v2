import { expect, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// The + menu's forms are fetched when the page is idle or at the press, not with the page.
const forms = /\/_next\/static\/.*\.js/;

test("a + form pressed before it has arrived waits, says so when it cannot come, and opens at the next press", async ({ page }) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  // Data saver: nothing is fetched ahead.
  await page.addInitScript(() => Object.defineProperty(navigator, "connection", { value: { saveData: true }, configurable: true }));
  await page.goto(`/workspaces/${tenant}/home`);
  await page.waitForLoadState("networkidle");
  const asked: string[] = [];
  let lost = true;
  await page.route(forms, (route) => { asked.push(route.request().url()); return lost ? route.abort() : route.continue(); });
  const press = async () => { await page.locator("[data-phone-create]").click(); await page.locator('[data-create-kind="reminder"]').click(); };
  await press();
  await expect(page.getByText("Could not connect. Please try again.")).toBeVisible();
  await expect(page.locator("[data-quick-loading]")).toHaveCount(0);
  expect(asked.length).toBeGreaterThan(0);
  lost = false;
  await press();
  await expect(page.getByRole("dialog").getByLabel("Remind me to")).toBeVisible();
});

test("a + form fetched while idle opens without a connection", async ({ page, context }) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  await page.goto(`/workspaces/${tenant}/home`);
  await page.waitForLoadState("networkidle");
  await context.setOffline(true);
  await page.locator("[data-phone-create]").click();
  await page.locator('[data-create-kind="reminder"]').click();
  await expect(page.getByRole("dialog").getByLabel("Remind me to")).toBeVisible();
  await context.setOffline(false);
});
