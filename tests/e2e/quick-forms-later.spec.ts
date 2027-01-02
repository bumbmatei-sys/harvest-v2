import { expect, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { QUIET_MS } from "../../src/lib/when-quiet";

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
  // The forms are fetched once the page has been quiet (src/lib/when-quiet.ts), so the connection is lost after that.
  await page.waitForTimeout(QUIET_MS + 7_000);
  await context.setOffline(true);
  await page.locator("[data-phone-create]").click();
  await page.locator('[data-create-kind="reminder"]').click();
  await expect(page.getByRole("dialog").getByLabel("Remind me to")).toBeVisible();
  await context.setOffline(false);
});

test("the + menu pressed again while it slides away opens and stays", async ({ page }) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  await page.goto(`/workspaces/${tenant}/home`);
  await page.waitForLoadState("networkidle");
  const plus = page.locator("[data-phone-create]"), menu = page.locator('[data-slot="phone-sheet"]'), row = page.locator('[data-create-kind="reminder"]');
  await plus.click();
  await expect(row).toBeVisible();
  // Ten times slower, all at the same rate: the press comes at the first moment the + can be reached again, as an impatient finger does.
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Animation.enable");
  await cdp.send("Animation.setPlaybackRate", { playbackRate: 0.1 });
  await page.keyboard.press("Escape");
  await plus.click();
  await cdp.send("Animation.setPlaybackRate", { playbackRate: 1 });
  await expect(menu).toHaveAttribute("data-state", "open");
  // It is on top and answers.
  await row.click({ timeout: 15_000 });
  await expect(page.getByRole("dialog").getByLabel("Remind me to")).toBeVisible();
});
