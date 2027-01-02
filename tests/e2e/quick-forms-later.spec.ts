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

test("the + menu pressed again while it slides away opens and stays", async ({ page }) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  await page.goto(`/workspaces/${tenant}/home`);
  await page.waitForLoadState("networkidle");
  // Slow on purpose, so the second press always falls inside it; what is going away no longer covers the + (as in its last moments).
  await page.addStyleTag({ content: '[data-slot="phone-sheet"][data-state="closed"] { animation-duration: 3s !important; pointer-events: none !important; } [data-slot="sheet-overlay"][data-state="closed"] { pointer-events: none !important; }' });
  const plus = page.locator("[data-phone-create]"), menu = page.locator('[data-slot="phone-sheet"]'), row = page.locator('[data-create-kind="reminder"]');
  await plus.click();
  await expect(row).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(menu).toHaveAttribute("data-state", "closed");
  // A real press: the browser lets React draw between the button's own handler and the page's, which is when the menu used to close itself.
  const at = (await plus.boundingBox())!;
  await page.mouse.click(at.x + at.width / 2, at.y + at.height / 2);
  await expect(menu).toHaveAttribute("data-state", "open");
  await page.waitForTimeout(500);
  await expect(menu).toHaveAttribute("data-state", "open");
  // A press outside that starts after it opened still closes it.
  await page.mouse.click(195, 20);
  await expect(menu).toHaveCount(0, { timeout: 15_000 });
});
