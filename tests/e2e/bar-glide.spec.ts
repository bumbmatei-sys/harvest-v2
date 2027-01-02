import { expect as base, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { unifiedNavOn } from "./helpers/unified-nav";

// The bottom bar's highlight lies under the finger while it slides along the bar, opens the nearest section on release, and never waits for a page.
// Real touch events. Synthetic data only.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
const bar = "[data-phone-tabs]";

async function open(page: Page) {
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  await page.goto(`/workspaces/${tenant}/home`);
  await expect(page.locator("[data-hydrated=true]")).toBeVisible();
  await expect(page.locator(bar)).toBeVisible();
  return tenant;
}
/** The middles of the bar's four items, and one finger on the glass of the screen. */
async function finger(page: Page) {
  const items = await page.locator(`${bar} a, ${bar} button`).evaluateAll((nodes) => nodes.map((n) => { const b = n.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; }));
  const cdp = await page.context().newCDPSession(page);
  const send = (type: "touchStart" | "touchMove" | "touchEnd", x?: number, y = items[0]!.y) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: x === undefined ? [] : [{ x, y }] });
  /** Slides in small steps, slowly enough not to read as a flick. */
  const slide = async (from: number, to: number, y?: number) => { for (let step = 1; step <= 12; step++) { await send("touchMove", from + ((to - from) * step) / 12, y); await page.waitForTimeout(20); } };
  return { items, send, slide };
}
/** How far the highlight's middle is from a point across the screen; 999 while none is drawn. */
const from = (page: Page, x: number) => page.locator(`${bar} > [data-glass-selection]`).evaluate((node, at) => {
  if ((node as HTMLElement).hidden || !node.getBoundingClientRect().width) return 999;
  const box = node.getBoundingClientRect();
  return Math.abs(box.x + box.width / 2 - at);
}, x);

for (const motion of ["no-preference", "reduce"] as const) {
  test(`the highlight lies under the finger and opens the nearest section (motion: ${motion})`, async ({ page }) => {
    test.skip(!unifiedNavOn, "the bottom bar ships with the unified menu");
    test.setTimeout(420_000);
    await page.emulateMedia({ reducedMotion: motion });
    await open(page);
    const { items, send, slide } = await finger(page);
    // Between two icons it is between them, exactly under the finger.
    const between = (items[0]!.x + items[1]!.x) / 2 + 7;
    await send("touchStart", items[0]!.x);
    await slide(items[0]!.x, between);
    await expect.poll(() => from(page, between)).toBeLessThan(1.5);
    await expect(page.locator(bar)).toHaveAttribute("data-glass-moving", "");
    // Off the bar it goes back, and nothing opens.
    await send("touchMove", between, items[0]!.y - 120);
    await send("touchEnd");
    await expect(page.locator(bar)).not.toHaveAttribute("data-glass-moving", "");
    await expect(page).toHaveURL(/home/);
    // A slow slide to People, a little past its middle, opens People.
    await send("touchStart", items[0]!.x);
    await slide(items[0]!.x, items[2]!.x + 9);
    await page.waitForTimeout(250);
    await send("touchEnd");
    await expect(page).toHaveURL(/crm\/people/);
    await expect.poll(() => from(page, items[2]!.x)).toBeLessThan(motion === "reduce" ? 999.5 : 1.5);
    // The slide ends on the tools button: the drawer opens.
    await expect(page.locator("[data-hydrated=true]")).toBeVisible();
    await send("touchStart", items[2]!.x);
    await slide(items[2]!.x, items[3]!.x);
    await page.waitForTimeout(250);
    await send("touchEnd");
    await expect(page.locator("[data-app-drawer][data-expanded]")).toBeVisible();
    // And a tap on the tools button still closes it.
    await send("touchStart", items[3]!.x);
    await send("touchEnd");
    await expect(page.locator("[data-app-drawer][data-expanded]")).toHaveCount(0);
  });
}

test("a quick flick goes one on", async ({ page }) => {
  test.skip(!unifiedNavOn, "the bottom bar ships with the unified menu");
  test.setTimeout(300_000);
  await open(page);
  const { items, send } = await finger(page);
  // Short of half way to Inbox, but fast.
  expect(28).toBeLessThan((items[1]!.x - items[0]!.x) / 2);
  await send("touchStart", items[0]!.x);
  await send("touchMove", items[0]!.x + 28);
  await send("touchEnd");
  await expect(page).toHaveURL(/\/mail/);
});
