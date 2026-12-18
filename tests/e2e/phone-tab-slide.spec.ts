import { mkdir } from "node:fs/promises";
import { expect as base, test, type CDPSession, type Locator, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { unifiedNavOn } from "./helpers/unified-nav";

// Phone bottom bar press-and-slide (Phase 7, founder's 12 Dec 2026 staging test): real touch sequences at 390x844 on the bottom tabs. Hold a tab
// to open its sections, slide sideways to swap the menu to the tab under the finger, slide up onto a section and let go to open it; a plain
// sideways swipe on the bar opens the tab under the finger. Nothing navigates while the finger is down. Synthetic data and the local test
// database only. Screenshots go to audit-shots/ (CI uploads them as an artifact).
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, hasTouch: true, viewport: { width: 390, height: 844 } });
const dir = "audit-shots";

type Point = { x: number; y: number };
const centre = async (locator: Locator): Promise<Point> => {
  const box = await locator.boundingBox();
  expect(box, "an on-screen target").not.toBeNull();
  return { x: box!.x + box!.width / 2, y: box!.y + box!.height / 2 };
};
/** One finger: down, moves, up, each step its own call so the test can look at the page while the finger is still down. */
function finger(page: Page, cdp: CDPSession) {
  let at: Point = { x: 0, y: 0 };
  return {
    down: async (point: Point) => { at = point; await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ ...point, id: 1 }] }); },
    move: async (to: Point, { steps = 12, ms = 180 } = {}) => {
      const from = at;
      for (let i = 1; i <= steps; i++) {
        const p = i / steps;
        await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: from.x + (to.x - from.x) * p, y: from.y + (to.y - from.y) * p, id: 1 }] });
        await page.waitForTimeout(ms / steps);
      }
      at = to;
    },
    up: async () => { await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); },
    /** A quick flick: the events carry their own times (16ms apart, like a 60Hz screen), so the speed the page measures does not depend on
     * how fast the test machine sends them. */
    flick: async (from: Point, dx: number, steps = 3) => {
      const t0 = Date.now() / 1000;
      await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ ...from, id: 1 }], timestamp: t0 });
      for (let i = 1; i <= steps; i++) {
        await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: from.x + (dx * i) / steps, y: from.y, id: 1 }], timestamp: t0 + 0.016 * i });
      }
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [], timestamp: t0 + 0.016 * steps + 0.004 });
      at = { x: from.x + dx, y: from.y };
    },
  };
}
async function shots(page: Page, name: string) {
  for (const mode of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: mode });
    await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, mode);
    await page.screenshot({ path: `${dir}/phone-tab-slide-${name}-390-${mode}.png` });
  }
  await page.emulateMedia({ colorScheme: "light" });
  await page.evaluate(() => { const root = document.documentElement; root.dataset.theme = "light"; root.classList.remove("dark"); });
}

test("phone bottom bar: hold and slide between tabs, slide up to a section, plain swipe, vertical drag", async ({ page }) => {
  test.setTimeout(300_000);
  await mkdir(dir, { recursive: true });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const root = `/workspaces/${tenant}`;
  await page.goto(`${root}/home`);
  const tabs = page.getByRole("navigation", { name: "Main menu" });
  const tab = (name: string) => tabs.getByRole("link", { name, exact: true });
  // The earlier bar's second tab is People (whose hold menu ends in Connect); with the unified menu it is Connect (whose menu ends in Connections).
  const peopleTab = unifiedNavOn ? "Connect" : "People", connectSection = unifiedNavOn ? "Connections" : "Connect";
  await expect(tab("Home")).toHaveAttribute("aria-current", "page");
  const cdp = await page.context().newCDPSession(page);
  const f = finger(page, cdp);
  const homeMenu = page.getByRole("menu", { name: "Home sections" }), peopleMenu = page.getByRole("menu", { name: `${peopleTab} sections` });
  const names = (await tabs.getByRole("link").evaluateAll((links) => links.map((link) => link.textContent?.trim() ?? ""))).filter(Boolean);
  expect(names.slice(0, 2)).toEqual(["Home", peopleTab]);
  expect(names).toContain("Publish");

  // Hold Home: its sections open (as before), and the page does not change.
  await f.down(await centre(tab("Home")));
  await page.waitForTimeout(700);
  await expect(homeMenu).toBeVisible();
  // Still holding, slide right onto People: only People's menu shows, the selection follows the finger, the address stays.
  await f.move(await centre(tab(peopleTab)));
  await expect(peopleMenu).toBeVisible();
  await expect(homeMenu).toHaveCount(0);
  await expect(tab(peopleTab)).toHaveAttribute("data-state", "on");
  await expect(tab("Home")).toHaveAttribute("data-state", "off");
  await expect(page).toHaveURL((url) => url.pathname === `${root}/home`);
  // Slide up onto Connect: it is highlighted (focused) and still nothing has navigated.
  const connect = peopleMenu.getByRole("menuitem", { name: connectSection });
  await f.move(await centre(connect), { steps: 8, ms: 160 });
  await expect(connect).toBeFocused();
  await expect(page).toHaveURL((url) => url.pathname === `${root}/home`);
  await shots(page, "slide-up");
  // Letting go opens Connect, and the menu closes.
  const released = Date.now();
  await f.up();
  await expect(page).toHaveURL((url) => url.pathname.startsWith(`${root}/connect`));
  const addressMs = Date.now() - released;
  await expect(tab(peopleTab)).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("menu")).toHaveCount(0);
  if (unifiedNavOn) await expect(page.getByRole("navigation", { name: "Sections" }).locator("a[aria-current='page']")).toHaveCount(1); // the open tab is named for the open page, so only its place is checked
  else await expect(page.getByRole("navigation", { name: "Sections" }).getByRole("link", { name: connectSection })).toHaveAttribute("aria-current", "page");
  console.log(`TAB_SLIDE release-to-address ${addressMs}ms`);

  // A hold let go on the bar keeps the menu open (as before), and a tap on an item still works.
  await f.down(await centre(tab("Home")));
  await page.waitForTimeout(700);
  await f.up();
  await expect(homeMenu).toBeVisible();
  await expect(page).toHaveURL((url) => url.pathname.startsWith(`${root}/connect`));

  // Pressing Home again picks that list back up (founder's 14 Dec 2026 staging report: it vanished at the touch and only a slide brought it
  // back). It must not close for a moment during the press, a real finger's small sideways drift must not close it, and the finger can slide
  // straight up onto a section without a second hold. A watcher counts every moment the list is not open (an exit animation would hide a
  // close from a retrying visibility check, and the hold would reopen it).
  await page.evaluate(() => {
    const flags = window as unknown as { __holdMenuGaps: number; __holdMenuWatch?: MutationObserver };
    flags.__holdMenuGaps = 0;
    const check = () => { if (document.querySelector('[role="menu"][aria-label="Home sections"]')?.getAttribute("data-state") !== "open") flags.__holdMenuGaps++; };
    flags.__holdMenuWatch = new MutationObserver(check);
    flags.__holdMenuWatch.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["data-state"] });
  });
  const homeTab = await centre(tab("Home"));
  await f.down(homeTab);
  await f.move({ x: homeTab.x + 12, y: homeTab.y + 2 }, { steps: 3, ms: 60 });
  await page.waitForTimeout(300);
  const homeItem = homeMenu.getByRole("menuitem").nth(1);
  await f.move(await centre(homeItem), { steps: 8, ms: 160 });
  await expect(homeItem).toBeFocused();
  // Back down onto the bar and let go there: the list stays, nothing opened.
  await f.move(homeTab, { steps: 6, ms: 120 });
  await f.up();
  await expect(homeMenu).toBeVisible();
  await expect(page).toHaveURL((url) => url.pathname.startsWith(`${root}/connect`));
  const gaps = await page.evaluate(() => {
    const flags = window as unknown as { __holdMenuGaps: number; __holdMenuWatch?: MutationObserver };
    flags.__holdMenuWatch?.disconnect();
    return flags.__holdMenuGaps;
  });
  expect(gaps, "moments the Home list was not open during the second press").toBe(0);

  // A plain sideways swipe (no hold) from People to Publish: the list kept open above closes as soon as the swipe starts (only the selection
  // moves, no list opens on the way), and Publish opens when the finger lifts.
  const peopleAt = await centre(tab(peopleTab)), publishAt = await centre(tab("Publish"));
  await f.down(peopleAt);
  await f.move(publishAt, { steps: 10, ms: 150 });
  await expect(page.getByRole("menu")).toHaveCount(0);
  await expect(tab("Publish")).toHaveAttribute("data-state", "on");
  await expect(page).toHaveURL((url) => url.pathname.startsWith(`${root}/connect`));
  await f.up();
  await expect(tab("Publish")).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("menu")).toHaveCount(0);

  // A sideways swipe dragged up off the bar and let go in the page is called off: nothing opens.
  const publishUrl = page.url();
  const homeAt = await centre(tab("Home"));
  await f.down(await centre(tab("Publish")));
  await f.move(homeAt, { steps: 8, ms: 120 });
  await f.move({ x: homeAt.x, y: homeAt.y - 300 }, { steps: 8, ms: 120 });
  await f.up();
  await page.waitForTimeout(700);
  expect(page.url()).toBe(publishUrl);
  await expect(tab("Publish")).toHaveAttribute("data-state", "on");
  await expect(page.getByRole("menu")).toHaveCount(0);

  // A short fast flick that ends on the same tab moves one tab (to the left here: Publish to the tab before it).
  const before = names[names.indexOf("Publish") - 1];
  await f.flick(await centre(tab("Publish")), -32, 2);
  await expect(tab(before)).toHaveAttribute("aria-current", "page");

  // A vertical drag that starts on the bar is not a tab gesture: no menu, no navigation.
  const here = page.url();
  const hereAt = await centre(tab(before));
  await f.down(hereAt);
  await f.move({ x: hereAt.x + 4, y: hereAt.y - 160 }, { steps: 10, ms: 150 });
  await f.up();
  await page.waitForTimeout(700);
  await expect(page.getByRole("menu")).toHaveCount(0);
  expect(page.url()).toBe(here);

  // A plain tap still opens the tab's first page, and closes the Home list a hold left open (as a tap outside it did before).
  await f.down(await centre(tab("Home")));
  await page.waitForTimeout(700);
  await f.up();
  await expect(homeMenu).toBeVisible();
  expect(page.url()).toBe(here);
  await f.down(await centre(tab("Home")));
  await f.up();
  await expect(tab("Home")).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("menu")).toHaveCount(0);
  await shots(page, "after-tap");
  // Desktop keeps its sidebar; the bottom bar is phones only.
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(page.locator("[data-phone-dock]")).toBeHidden();
  for (const mode of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: mode });
    await page.evaluate((value) => { const r = document.documentElement; r.dataset.theme = value; r.classList.toggle("dark", value === "dark"); }, mode);
    await page.screenshot({ path: `${dir}/phone-tab-slide-desktop-1440-${mode}.png` });
  }
  expect(errors).toEqual([]);
});
