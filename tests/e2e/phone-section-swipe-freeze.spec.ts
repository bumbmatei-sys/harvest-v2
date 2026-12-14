import { expect as base, test, type CDPSession, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// Phase 8 Step 3 (smooth pill swipe): measures what a person sees after letting go of a section swipe on a phone, with each section's page held
// back by the server for SERVER_MS (staging pays 7 to 45 database round trips per section change, docs/performance/2026-12-13-speed-baseline.md).
// motionMs: release until the page visibly moves (the slide starts). contentMs: release until the new section is on screen and still.
// longestFrameMs: the longest gap between animation frames in the 2 s after release (main-thread stalls). Synthetic data, local database only.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, hasTouch: true, viewport: { width: 390, height: 844 } });

const SERVER_MS = 800;
const SWIPES = 6;

type Measure = { motionMs: number | null; contentMs: number | null; longestFrameMs: number };
declare global { interface Window { __swipeMeasure?: Measure & { done: boolean } } }

async function drag(page: Page, cdp: CDPSession, fromX: number, toX: number, y: number) {
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: fromX, y, id: 1 }] });
  for (let i = 1; i <= 20; i++) {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: fromX + ((toX - fromX) * i) / 20, y, id: 1 }] });
    await page.waitForTimeout(10);
  }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
}

async function quietY(page: Page) {
  const y = await page.evaluate(() => {
    const hit = (x: number, y: number) => !!document.elementFromPoint(x, y)?.closest("a, button, input, textarea, select, [role], [aria-haspopup], [data-no-section-swipe]");
    const busy = (x: number, y: number) => [-24, 0, 24].some((dx) => [-24, 0, 24].some((dy) => hit(x + dx, y + dy)));
    for (let y = 300; y <= 640; y += 10) if (!busy(70, y) && !busy(320, y) && !busy(195, y)) return y;
    return null;
  });
  expect(y, "a quiet content row").not.toBeNull();
  return y!;
}

/** Starts watching from the next touch release: the first frame the page layer moves, the frame the new section is on screen and still. */
async function watchRelease(page: Page) {
  await page.evaluate(() => {
    const state = { motionMs: null as number | null, contentMs: null as number | null, longestFrameMs: 0, done: false };
    window.__swipeMeasure = state;
    const from = location.pathname;
    // The page layer only: the old View Transition's page group, or the main element and the section placeholder.
    const pageLayer = (animation: Animation) => {
      const effect = animation.effect as KeyframeEffect | null;
      const target = effect?.target;
      if (!target) return false;
      if (target === document.documentElement) return (effect?.pseudoElement ?? "").includes("harvest-section-page");
      return target.matches("main, [data-section-placeholder]");
    };
    const onUp = (event: PointerEvent) => {
      if (event.pointerType !== "touch") return;
      window.removeEventListener("pointerup", onUp, true);
      const t0 = performance.now();
      let last = t0;
      const tick = (now: number) => {
        state.longestFrameMs = Math.max(state.longestFrameMs, now - last);
        last = now;
        const layer = document.getAnimations().filter(pageLayer);
        if (state.motionMs === null && layer.some((animation) => animation.playState === "running" && Number(animation.currentTime ?? 0) > 0)) state.motionMs = now - t0;
        const placeholder = document.querySelector<HTMLElement>("[data-section-placeholder]");
        const still = layer.every((animation) => animation.playState !== "running") && !document.documentElement.dataset.sectionSwipe
          && (!placeholder || placeholder.hidden) && !(document.querySelector("main")?.style.transform ?? "").includes("px");
        if (state.contentMs === null && location.pathname !== from && still) state.contentMs = now - t0;
        if (now - t0 < 2000 || (state.contentMs === null && now - t0 < 6000)) requestAnimationFrame(tick);
        else state.done = true;
      };
      requestAnimationFrame(tick);
    };
    window.addEventListener("pointerup", onUp, true);
  });
}

const median = (values: number[]) => { const sorted = [...values].sort((a, b) => a - b); return sorted[Math.floor(sorted.length / 2)]; };

test("phone section swipe: time from release to motion and to the new section (server held back)", async ({ page }) => {
  test.setTimeout(240_000);
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  await page.goto(`/workspaces/${tenant}/crm/people`);
  const pills = page.getByRole("navigation", { name: "Sections" });
  await expect(pills.getByRole("link").first()).toHaveAttribute("aria-current", "page");
  const hrefs = await pills.getByRole("link").evaluateAll((links) => links.map((link) => new URL((link as HTMLAnchorElement).href).pathname));
  expect(hrefs.length).toBeGreaterThanOrEqual(2);
  // Every section page (not its prefetch) answers SERVER_MS late, as a slow staging round trip would.
  await page.route((url) => hrefs.includes(url.pathname), async (route) => {
    const headers = route.request().headers();
    if (headers.rsc === "1" && !headers["next-router-prefetch"]) await new Promise((resolve) => setTimeout(resolve, SERVER_MS));
    await route.continue();
  });
  const cdp = await page.context().newCDPSession(page);
  await page.waitForTimeout(500);

  const results: Measure[] = [];
  let index = 0;
  for (let swipe = 0; swipe < SWIPES; swipe++) {
    const forward = index === 0;
    const y = await quietY(page);
    await watchRelease(page);
    await drag(page, cdp, forward ? 320 : 70, forward ? 70 : 320, y);
    index += forward ? 1 : -1;
    await expect(page).toHaveURL((url) => url.pathname === hrefs[index]);
    await expect.poll(() => page.evaluate(() => window.__swipeMeasure?.done === true), { timeout: 10_000 }).toBe(true);
    const measure = await page.evaluate(() => { const { motionMs, contentMs, longestFrameMs } = window.__swipeMeasure!; return { motionMs, contentMs, longestFrameMs }; });
    results.push(measure);
    await page.waitForTimeout(400);
  }

  const summary = {
    serverMs: SERVER_MS,
    swipes: results.map((result) => ({ motionMs: result.motionMs === null ? null : Math.round(result.motionMs), contentMs: result.contentMs === null ? null : Math.round(result.contentMs), longestFrameMs: Math.round(result.longestFrameMs) })),
    medianMotionMs: Math.round(median(results.map((result) => result.motionMs ?? 6000))),
    medianContentMs: Math.round(median(results.map((result) => result.contentMs ?? 6000))),
    medianLongestFrameMs: Math.round(median(results.map((result) => result.longestFrameMs))),
  };
  console.log(`SECTION_SWIPE_MEASURE ${JSON.stringify(summary)}`);
  test.info().annotations.push({ type: "section-swipe-measure", description: JSON.stringify(summary) });
  // The page starts moving within a few frames of the release, whatever the server is doing, and the new section still arrives.
  for (const result of results) {
    expect(result.motionMs, "the slide starts").not.toBeNull();
    expect(result.contentMs, "the new section shows").not.toBeNull();
  }
  expect(summary.medianMotionMs).toBeLessThan(150);
});
