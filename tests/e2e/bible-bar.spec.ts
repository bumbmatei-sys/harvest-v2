import type { CDPSession } from "@playwright/test";
import { expect as baseExpect, test, type Page } from "./helpers/test";

// The Bible's bottom bar and chapter pill (founder, 22 Dec 2026), with real touch flings: scrolling down hides the bar once and it stays hidden,
// also at the end; a bounce does not show it; a clear scroll up and the top of the page do; the pill never overlaps the dock.
const expect = baseExpect.configure({ timeout: 20_000 });
test.use({ hasTouch: true, isMobile: true });

async function drag(cdp: CDPSession, dy: number) {
  const x = 195, from = dy < 0 ? 600 : 250;
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y: from }] });
  for (let step = 1; step <= 6; step++) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: from + dy * step / 6 }] });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
}
/** Momentum is over: the position holds for two animation frames. */
const still = (page: Page) => page.waitForFunction(() => new Promise<boolean>((done) => { const y = scrollY; setTimeout(() => done(y === scrollY && document.getAnimations().length === 0), 250); }));
const gap = async (page: Page) => (await page.locator("[data-phone-dock]").boundingBox())!.y - await page.locator("[data-reader-bar=phone]").boundingBox().then((box) => box!.y + box!.height);

for (const width of [390, 320]) {
  test(`fast flings hide the bar once, and the chapter pill never overlaps the dock at ${width}`, async ({ page }) => {
    test.setTimeout(180_000);
    await page.setViewportSize({ width, height: width === 390 ? 844 : 640 });
    await page.goto("/bible");
    await expect(page.locator('[data-reader-text] [data-verse="1"]').first()).toBeVisible();
    await still(page);
    const html = page.locator("html"), cdp = await page.context().newCDPSession(page);
    expect(Math.round(await gap(page))).toBe(8);
    await page.evaluate(() => {
      const seen: string[] = []; (window as unknown as { chrome: string[] }).chrome = seen;
      new MutationObserver(() => seen.push(document.documentElement.hasAttribute("data-chrome-hidden") ? "hide" : "show")).observe(document.documentElement, { attributes: true, attributeFilter: ["data-chrome-hidden"] });
    });
    const changes = () => page.evaluate(() => (window as unknown as { chrome: string[] }).chrome.splice(0));

    for (let fling = 0; fling < 8; fling++) await drag(cdp, -420);
    await still(page);
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollHeight - innerHeight - scrollY)).toBeLessThanOrEqual(1);
    await expect(html).toHaveAttribute("data-chrome-hidden", "");
    expect(await changes()).toEqual(["hide"]);
    // Hidden, the pill rests just above the screen's bottom edge, clear of where the dock went.
    expect(Math.round(await gap(page))).toBeGreaterThanOrEqual(8);
    const pill = (await page.locator("[data-reader-bar=phone]").boundingBox())!;
    expect(Math.round(page.viewportSize()!.height - pill.y - pill.height)).toBe(12);
    // Pushing past the end bounces; that is not scrolling up.
    await drag(cdp, -300);
    await still(page);
    expect(await changes()).toEqual([]);
    // A small waver is not a scroll up either; a clear one is.
    await page.evaluate(() => window.scrollBy(0, -12));
    await still(page);
    expect(await changes()).toEqual([]);
    await page.evaluate(() => window.scrollBy(0, -60));
    await expect(html).not.toHaveAttribute("data-chrome-hidden");
    await still(page);
    expect(Math.round(await gap(page))).toBe(8);
    await page.screenshot({ path: `audit-shots/bible-bar-${width}-light.png` });
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(html).not.toHaveAttribute("data-chrome-hidden");
  });
}
