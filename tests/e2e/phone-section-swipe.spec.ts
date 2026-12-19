import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { expect as base, test, type CDPSession, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { unifiedNavOn } from "./helpers/unified-nav";

// Phone section swipe (stacked on PR 375's phone menu): real touch sequences at 390x844 drive the sideways swipe between the open tab's section
// pills. Synthetic data and the local test database only. The founder demo video is recorded only when SWIPE_DEMO_DIR is set.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, hasTouch: true, viewport: { width: 390, height: 844 } });

type Point = { x: number; y: number };
/** A human-looking drag: touch down, `steps` moves over `ms`, an optional hold, then lift. */
async function drag(page: Page, cdp: CDPSession, from: Point, to: Point, { steps = 25, ms = 250, hold = 0 } = {}) {
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: from.x, y: from.y, id: 1 }] });
  for (let i = 1; i <= steps; i++) {
    const p = i / steps;
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: from.x + (to.x - from.x) * p, y: from.y + (to.y - from.y) * p, id: 1 }] });
    await page.waitForTimeout(ms / steps);
  }
  if (hold) await page.waitForTimeout(hold);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
}
/** A content row where both swipe ends land on plain page content (no control, field or scroller), so the test drives the swipe itself. */
async function quietY(page: Page) {
  const y = await page.evaluate(() => {
    // Touch adjustment snaps a finger to a control within its radius, so the whole neighbourhood of each point must be plain content.
    const hit = (x: number, y: number) => !!document.elementFromPoint(x, y)?.closest("a, button, input, textarea, select, [role], [aria-haspopup], [data-no-section-swipe]");
    const busy = (x: number, y: number) => [-24, 0, 24].some((dx) => [-24, 0, 24].some((dy) => hit(x + dx, y + dy)));
    for (let y = 300; y <= 640; y += 10) if (!busy(70, y) && !busy(320, y) && !busy(195, y)) return y;
    return null;
  });
  expect(y, "a quiet content row").not.toBeNull();
  return y!;
}
const swipeLeft = async (page: Page, cdp: CDPSession, y?: number) => { const at = y ?? await quietY(page); await drag(page, cdp, { x: 320, y: at }, { x: 70, y: at }); };
const swipeRight = async (page: Page, cdp: CDPSession, y?: number) => { const at = y ?? await quietY(page); await drag(page, cdp, { x: 70, y: at }, { x: 320, y: at }); };
/** Waits until no section transition is running and the page sits at rest. */
async function settled(page: Page) {
  await expect.poll(() => page.evaluate(() => {
    const main = document.querySelector("main"), placeholder = document.querySelector<HTMLElement>("[data-section-placeholder]");
    return (!placeholder || placeholder.hidden) && !(main?.style.transform ?? "").includes("px") && !(main?.getAnimations() ?? []).some((animation) => animation.playState === "running");
  })).toBe(true);
  await page.waitForTimeout(150);
}

async function setUp(page: Page) {
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  await page.goto(`/workspaces/${tenant}/crm/people`);
  const pills = page.getByRole("navigation", { name: "Sections" });
  await expect(pills.getByRole("link").first()).toHaveAttribute("aria-current", "page");
  const hrefs = await pills.getByRole("link").evaluateAll((links) => links.map((link) => new URL((link as HTMLAnchorElement).href).pathname));
  expect(hrefs.length).toBeGreaterThanOrEqual(3);
  return { pills, hrefs, cdp: await page.context().newCDPSession(page) };
}
const current = (page: Page) => page.getByRole("navigation", { name: "Sections" }).locator('[aria-current="page"]');

test("phone section swipe: swipe, spring back, ends, opt-outs, taps and reduced motion", async ({ page }) => {
  test.setTimeout(300_000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const { pills, hrefs, cdp } = await setUp(page);
  const at = async (index: number) => {
    await expect(page).toHaveURL((url) => url.pathname === hrefs[index]);
    await expect(current(page)).toHaveAttribute("href", hrefs[index]);
    await settled(page);
    // No gesture may leave a menu or other overlay open behind it.
    await expect(page.getByRole("menu")).toHaveCount(0);
  };
  await settled(page);

  // A left swipe opens the next section; a right swipe goes back.
  await swipeLeft(page, cdp);
  await at(1);
  await swipeRight(page, cdp);
  await at(0);

  // The release never waits on the server (Phase 8 Step 3): with the next section held back, the placeholder slides in at once, the page is
  // not frozen, and the new section replaces the placeholder when it arrives.
  let release: () => void = () => undefined;
  const held = new Promise<void>((resolve) => { release = resolve; });
  const next = (url: URL) => url.pathname === hrefs[1];
  await page.route(next, async (route) => {
    const headers = route.request().headers();
    if (headers.rsc === "1" && !headers["next-router-prefetch"]) await held;
    await route.continue();
  });
  await swipeLeft(page, cdp);
  const placeholder = page.locator("[data-section-placeholder]");
  await expect(placeholder).toBeVisible();
  await expect(placeholder.getByRole("status", { name: "Loading section" })).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.querySelector("main")?.getBoundingClientRect().right ?? 1)).toBeLessThanOrEqual(0);
  release();
  await at(1);
  await expect(placeholder).toBeHidden();
  await page.unroute(next);
  await swipeRight(page, cdp);
  await at(0);

  // A pill clicked during a change ends on the clicked section, whichever request answers first; a click on the section the swipe started from
  // ends there; losing the connection mid-change leaves nothing hidden or shifted. Under Next 16 a prefetched section takes its address about
  // 70 ms after the release, before its data, so a change normally ends when the slide does.
  const stalled: { path: string; resolve: () => void }[] = [];
  const requests: string[] = [];
  const unstall = (path?: string) => {
    for (const entry of [...stalled]) if (!path || entry.path === path) { stalled.splice(stalled.indexOf(entry), 1); entry.resolve(); }
  };
  const later = (url: URL) => url.pathname === hrefs[0] || url.pathname === hrefs[1] || url.pathname === hrefs[2];
  await page.route(later, async (route) => {
    const headers = route.request().headers();
    const path = new URL(route.request().url()).pathname;
    if (headers.rsc === "1" && headers["next-router-prefetch"]) requests.push(`prefetch ${path.split("/").slice(3).join("/")}`);
    if (headers.rsc === "1" && !headers["next-router-prefetch"]) {
      requests.push(path.split("/").slice(3).join("/"));
      await new Promise<void>((resolve) => { stalled.push({ path, resolve }); });
    }
    // A request the router gave up on while it was held is already closed; nothing is left to send.
    await route.continue().catch(() => undefined);
  });
  // What the screen did, for the failure message: each change of address or of the placeholder, with its time.
  const timeline = async () => page.evaluate(() => (window as unknown as { __swipeTimeline?: string[] }).__swipeTimeline?.join(" | ") ?? "");
  await page.evaluate(() => {
    const log: string[] = [];
    (window as unknown as { __swipeTimeline?: string[] }).__swipeTimeline = log;
    const t0 = performance.now();
    let last = "";
    const tick = () => {
      const placeholder = document.querySelector<HTMLElement>("[data-section-placeholder]");
      const now = `${location.pathname.split("/").slice(3).join("/")} ${placeholder && !placeholder.hidden ? "placeholder" : "page"}`;
      if (now !== last) { log.push(`${Math.round(performance.now() - t0)}ms ${now}`); last = now; }
      if (log.length < 200) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    // Taps on links, before and after the page's own handlers, and how much the content area holds when the address changes.
    const href = (event: Event) => ((event.target as Element | null)?.closest("a")?.getAttribute("href") ?? "").split("/").slice(3).join("/");
    document.addEventListener("click", (event) => log.push(`${Math.round(performance.now() - t0)}ms click ${href(event)}`), true);
    window.addEventListener("click", (event) => log.push(`${Math.round(performance.now() - t0)}ms click handled prevented=${event.defaultPrevented}`));
    const content = () => document.querySelector("[data-shell-content]")?.textContent?.trim().length ?? -1;
    let lastPath = location.pathname;
    setInterval(() => { if (location.pathname !== lastPath) { lastPath = location.pathname; log.push(`${Math.round(performance.now() - t0)}ms content ${content()} chars`); } }, 20);
  });
  // A pill clicked while the slide runs. The click is sent to the link itself: in CI a touch tap straight after the swipe produced no click
  // event at all (the browser's own gesture handling swallowed it; d396fd1's log showed no click), which says nothing about the app.
  const click = (index: number) => pills.getByRole("link").nth(index).evaluate((link: HTMLElement) => link.click());
  const failure = async (error: unknown) => new Error(`${(error as Error).message}\nrequests: ${requests.join(", ")}\nscreen: ${await timeline()}`);
  await swipeLeft(page, cdp);
  await click(2);
  // The section the click replaced answers first, then the clicked one: the clicked section opens and stays open once every request has
  // answered.
  unstall(hrefs[1]);
  await page.waitForTimeout(600);
  try {
    await expect.poll(async () => { unstall(hrefs[2]); return new URL(page.url()).pathname; }).toBe(hrefs[2]);
    await at(2);
    unstall();
    await page.waitForTimeout(800);
    expect(new URL(page.url()).pathname).toBe(hrefs[2]);
  } catch (error) { throw await failure(error); }
  await expect(placeholder).toBeHidden();
  console.log(`SECTION_SWIPE_RETARGET requests: ${requests.join(", ")}; screen: ${await timeline()}`);
  // The other order: the clicked section answers first, and the replaced one answering later does not take the screen back.
  await swipeRight(page, cdp);
  await click(0);
  try {
    await expect.poll(async () => { unstall(hrefs[0]); return new URL(page.url()).pathname; }).toBe(hrefs[0]);
    await at(0);
    unstall();
    await page.waitForTimeout(800);
    expect(new URL(page.url()).pathname).toBe(hrefs[0]);
  } catch (error) { throw await failure(error); }
  await expect(placeholder).toBeHidden();
  // A click on the section the swipe started from, while the slide runs: the screen ends on that section, at rest, whatever answers when.
  await click(2);
  await expect.poll(async () => { unstall(); return new URL(page.url()).pathname; }).toBe(hrefs[2]);
  await at(2);
  await swipeRight(page, cdp);
  await click(2);
  try {
    await expect.poll(async () => { unstall(); await page.waitForTimeout(300); return new URL(page.url()).pathname; }).toBe(hrefs[2]);
    unstall();
    await page.waitForTimeout(800);
    expect(new URL(page.url()).pathname).toBe(hrefs[2]);
  } catch (error) { throw await failure(error); }
  await at(2);
  await expect.poll(() => page.evaluate(() => document.querySelector("main")?.getBoundingClientRect().left ?? -1)).toBe(0);
  // Losing the connection mid-change leaves nothing hidden or shifted (what the router shows next is its own offline handling).
  await swipeRight(page, cdp);
  await page.context().setOffline(true);
  await expect(placeholder).toBeHidden();
  await expect.poll(() => page.evaluate(() => document.querySelector("main")?.getBoundingClientRect().left ?? -1)).toBe(0);
  await page.context().setOffline(false);
  unstall();
  await page.unroute(later);
  await page.goto(hrefs[0]);
  await at(0);

  // A short slow drag springs back without navigating.
  const slow = await quietY(page);
  await drag(page, cdp, { x: 220, y: slow }, { x: 160, y: slow }, { steps: 25, ms: 600, hold: 200 });
  await page.waitForTimeout(600);
  await at(0);

  // At the first section a right swipe stays put (rubber band, spring back).
  await swipeRight(page, cdp);
  await page.waitForTimeout(600);
  await at(0);

  // A vertical drag scrolls and does not navigate.
  await page.locator("[data-shell-content]").evaluate((el) => { const tall = document.createElement("div"); tall.dataset.testTall = ""; tall.style.height = "2000px"; el.append(tall); });
  // A real touch drag up: the browser pans the content (touch-action pan-y) and the swipe stays out of it.
  await drag(page, cdp, { x: 200, y: 600 }, { x: 212, y: 250 });
  await expect.poll(() => page.locator("main").evaluate((el) => el.scrollTop)).toBeGreaterThan(50);
  await at(0);
  await page.locator("main").evaluate((el) => { el.querySelector("[data-test-tall]")?.remove(); el.scrollTop = 0; });

  // A swipe that starts in a sideways scroller or in a text field does not navigate.
  await page.locator("[data-shell-content]").evaluate((el) => {
    const box = document.createElement("div");
    box.dataset.testOptOuts = "";
    box.style.cssText = "position:relative;z-index:30";
    box.innerHTML = '<div data-test-scroller style="overflow-x:auto;height:80px"><div style="width:1600px;height:80px"></div></div><input data-test-input aria-label="Test field" style="height:60px;width:100%">';
    el.prepend(box);
  });
  const scroller = await page.locator("[data-test-scroller]").boundingBox();
  const input = await page.locator("[data-test-input]").boundingBox();
  await swipeLeft(page, cdp, scroller!.y + 40);
  await page.waitForTimeout(600);
  await at(0);
  await swipeLeft(page, cdp, input!.y + 30);
  await page.waitForTimeout(600);
  await at(0);
  await page.locator("[data-test-opt-outs]").evaluate((el) => el.remove());

  // A swipe across the pill row itself scrolls that row (it is not the swipe surface) and never changes section.
  const row = await pills.boundingBox();
  await drag(page, cdp, { x: 300, y: row!.y + row!.height / 2 }, { x: 60, y: row!.y + row!.height / 2 });
  await page.waitForTimeout(600);
  await at(0);

  // A swipe that starts within 24px of the screen edge belongs to the system back gesture.
  const edge = await quietY(page);
  await drag(page, cdp, { x: 386, y: edge }, { x: 80, y: edge });
  await page.waitForTimeout(600);
  await at(0);

  // Tapping a pill navigates (same slide); aria-current follows.
  const lastIndex = hrefs.length - 1;
  await pills.getByRole("link").nth(lastIndex).tap();
  await at(lastIndex);
  // At the last section a left swipe stays put (the unified menu's Connect has four sections, the earlier tabs three).
  await swipeLeft(page, cdp);
  await page.waitForTimeout(600);
  await at(lastIndex);
  // Keyboard: Enter on a pill still navigates and focus stays on the pill row.
  await pills.getByRole("link").nth(1).focus();
  await page.keyboard.press("Enter");
  await at(1);
  await expect(pills.getByRole("link").nth(1)).toBeFocused();

  // Reduced motion: no slide, the swipe still navigates.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await swipeRight(page, cdp);
  await at(0);
  await swipeLeft(page, cdp);
  await at(1);
  await page.emulateMedia({ reducedMotion: "no-preference" });

  // Store after Social (Harvest Mobile M8: Selling, Your access and Analytics): the new tab's own sections, the first one current.
  // With the unified menu the last destination is Manage: Finance, Products, Files, Automations, the first one current.
  await page.getByRole("navigation", { name: "Main menu" }).getByRole("link", { name: unifiedNavOn ? "Manage" : "Store", exact: true }).click();
  await expect(pills.getByRole("link")).toHaveText(unifiedNavOn ? ["Fundraising", "Products", "Files", "Automations"] : ["Selling", "Your access", "Analytics"]); // the open tab names its open page (Finance opens on Fundraising)
  await expect(unifiedNavOn ? pills.getByRole("link").first() : pills.getByRole("link", { name: "Selling" })).toHaveAttribute("aria-current", "page");

  expect(errors).toEqual([]);
});

test("phone section swipe: founder demo video", async ({ browser }) => {
  const out = process.env.SWIPE_DEMO_DIR;
  test.skip(!out, "set SWIPE_DEMO_DIR to record the demo");
  test.setTimeout(300_000);
  await mkdir(out!, { recursive: true });
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, colorScheme: "light", recordVideo: { dir: join(out!, "raw"), size: { width: 390, height: 844 } } });
  const page = await context.newPage();
  const { pills, hrefs, cdp } = await setUp(page);
  await settled(page);
  await page.waitForTimeout(800);
  const at = async (index: number) => { await expect(page).toHaveURL((url) => url.pathname === hrefs[index]); await settled(page); await page.waitForTimeout(700); };
  await swipeLeft(page, cdp); await at(1);
  await swipeLeft(page, cdp); await at(2);
  await swipeRight(page, cdp); await at(1);
  // A short, slow pull springs back.
  const slow = await quietY(page);
  await drag(page, cdp, { x: 240, y: slow }, { x: 170, y: slow }, { steps: 25, ms: 500, hold: 150 });
  await page.waitForTimeout(900);
  await swipeRight(page, cdp); await at(0);
  // At the first section the content resists and springs back.
  await swipeRight(page, cdp);
  await page.waitForTimeout(900);
  await pills.getByRole("link").nth(2).tap(); await at(2);
  await pills.getByRole("link").nth(0).tap(); await at(0);
  await page.waitForTimeout(500);
  const video = page.video()!;
  await context.close();
  await video.saveAs(join(out!, "phone-section-swipe.webm"));
  await video.delete();
});

// Screens for the founder (CI uploads audit-shots/): the placeholder mid-change and the settled section on a phone, light and dark, and the
// desktop page, which this change leaves as it was. Never committed.
test("phone section swipe: screenshots of the placeholder, light and dark", async ({ page }) => {
  test.setTimeout(180_000);
  const dir = process.env.SWIPE_SHOTS ?? "audit-shots/section-swipe";
  await mkdir(dir, { recursive: true });
  const { hrefs, cdp } = await setUp(page);
  const waiting: (() => void)[] = [];
  const release = () => { for (const resolve of waiting.splice(0)) resolve(); };
  const next = (url: URL) => url.pathname === hrefs[1] || url.pathname === hrefs[0];
  await page.route(next, async (route) => {
    const headers = route.request().headers();
    if (headers.rsc === "1" && !headers["next-router-prefetch"]) await new Promise<void>((resolve) => { waiting.push(resolve); });
    await route.continue();
  });
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await settled(page);
    await page.screenshot({ path: join(dir, `phone-${scheme}-section.png`) });
    const forward = new URL(page.url()).pathname === hrefs[0];
    if (forward) await swipeLeft(page, cdp); else await swipeRight(page, cdp);
    await expect(page.locator("[data-section-placeholder]")).toBeVisible();
    await page.waitForTimeout(500);
    await page.screenshot({ path: join(dir, `phone-${scheme}-placeholder.png`) });
    release();
    await expect(page).toHaveURL((url) => url.pathname === hrefs[forward ? 1 : 0]);
    await settled(page);
  }
  await page.unroute(next);
  await page.setViewportSize({ width: 1280, height: 800 });
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.waitForTimeout(300);
    await page.screenshot({ path: join(dir, `desktop-${scheme}.png`) });
  }
});
