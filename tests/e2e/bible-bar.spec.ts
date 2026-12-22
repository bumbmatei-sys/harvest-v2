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
    // The last chapter of the Bible: nothing loads below it, so the page has an end to fling into.
    await page.goto("/bible?ref=REV.22");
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

test("coming back to a scrolled chapter, or opening a verse, shows the bar until someone scrolls", async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 390, height: 844 });
  const html = page.locator("html"), cdp = await page.context().newCDPSession(page);
  const shownThenHides = async () => {
    await expect(page.locator('[data-reader-text] [data-verse="1"]').first()).toBeAttached();
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(100);
    await still(page);
    await expect(html).not.toHaveAttribute("data-chrome-hidden");
    // Then scrolling works as ever (up a little first: a verse near the end can open the page at its end).
    await drag(cdp, 300);
    await still(page);
    await expect(html).not.toHaveAttribute("data-chrome-hidden");
    await drag(cdp, -300);
    await expect(html).toHaveAttribute("data-chrome-hidden", "");
  };

  await page.goto("/bible");
  await expect(page.locator('[data-reader-text] [data-verse="1"]').first()).toBeVisible();
  await still(page);
  await drag(cdp, -420);
  await drag(cdp, -420);
  await expect(html).toHaveAttribute("data-chrome-hidden", "");
  await still(page);
  await drag(cdp, 200);
  await expect(html).not.toHaveAttribute("data-chrome-hidden");
  await still(page);
  await page.waitForFunction(() => Object.keys(document.querySelector('a[href="/coming-soon/bible"]') ?? {}).some((key) => key.startsWith("__reactProps")));
  await page.locator('a[href="/coming-soon/bible"]').filter({ visible: true }).first().click();
  await expect(page).toHaveURL(/coming-soon/);
  await still(page);
  await page.goBack();
  await expect(page.locator('[data-reader-text] [data-verse="1"]').first()).toBeAttached();
  await still(page);
  // The browser only puts the position back when the chapter is there in time; otherwise make the same jump it would, with nobody touching.
  await page.evaluate(() => { if (scrollY === 0) scrollTo(0, 650); });
  await shownThenHides();

  await page.goto("/bible?ref=JHN.1&verse=14");
  await shownThenHides();

  // The verse sheet: after it closes, a slow scroll up shows the bar once and it stays.
  await still(page);
  const verse = await page.evaluate(() => [...document.querySelectorAll('[data-reader-text] [data-verse]')].find((node) => { const box = node.getBoundingClientRect(); return box.top > 200 && box.top < 500; })!.getAttribute("data-verse"));
  await page.locator(`[data-reader-text] [data-verse="${verse}"]`).first().tap();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await still(page);
  await page.evaluate(() => {
    const seen: string[] = []; (window as unknown as { chrome: string[] }).chrome = seen;
    new MutationObserver(() => seen.push(document.documentElement.hasAttribute("data-chrome-hidden") ? "hide" : "show")).observe(document.documentElement, { attributes: true, attributeFilter: ["data-chrome-hidden"] });
  });
  for (let i = 0; i < 6; i++) { await drag(cdp, 40); await still(page); }
  expect(await page.evaluate(() => (window as unknown as { chrome: string[] }).chrome)).toEqual([]);
  await expect(html).not.toHaveAttribute("data-chrome-hidden");
});

test("a short chapter keeps the bar while the next one loads below it", async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 390, height: 844 });
  const html = page.locator("html"), cdp = await page.context().newCDPSession(page);
  for (const mode of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: mode });
    await page.goto("/bible?ref=PSA.117");
    await expect(page.locator('[data-reader-text] [data-verse="2"]').first()).toBeVisible();
    // The next chapter arrives by itself; that is not a person scrolling.
    await expect(page.locator('[data-chapter="PSA.118"]')).toBeAttached();
    await still(page);
    await expect(html).not.toHaveAttribute("data-chrome-hidden");
    await expect(page.locator("[data-phone-tabs]")).toBeInViewport();
    await page.screenshot({ path: `audit-shots/bible-bar-short-${mode}.png` });
    await drag(cdp, -420);
    await expect(html).toHaveAttribute("data-chrome-hidden", "");
    await still(page);
    await drag(cdp, 200);
    await expect(html).not.toHaveAttribute("data-chrome-hidden");
  }
});
